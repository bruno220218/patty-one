import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * Drag and drop with pointer events, for mouse and touch (no library): with the mouse the drag
 * starts after moving a few pixels; on a phone after holding the card for a moment, so a normal
 * swipe still scrolls the page. Drop targets are elements with `data-solta="<id>"`; a plain tap
 * stays a click.
 */

type Arrasto<T> = { dado: T; rotulo: string; x: number; y: number; alvo: string | null };

type Contexto = {
  iniciar: (e: React.PointerEvent, dado: unknown, rotulo: string) => void;
  alvo: string | null;
  arrastando: boolean;
};

const Ctx = createContext<Contexto | null>(null);

const SEGURAR_MS = 280;
const DISTANCIA_MOUSE = 6;
const TOLERANCIA_TOQUE = 10;

const BORDA = 48;
const PASSO = 9;

/**
 * While dragging near an edge, scrolls the horizontal container under the finger
 * (`data-rolagem-x`) or the page, so a column or day off screen can be reached.
 */
function rolarNaBorda(x: number, y: number): boolean {
  let rolou = false;
  // The horizontal container at the finger's height (the finger may be on the page margin).
  const caixa = [...document.querySelectorAll<HTMLElement>("[data-rolagem-x]")].find((el) => {
    const r = el.getBoundingClientRect();
    return y >= r.top && y <= r.bottom;
  });
  if (caixa) {
    const r = caixa.getBoundingClientRect();
    const antes = caixa.scrollLeft;
    if (x < Math.max(r.left, 0) + BORDA) caixa.scrollLeft -= PASSO;
    else if (x > Math.min(r.right, window.innerWidth) - BORDA) caixa.scrollLeft += PASSO;
    rolou = caixa.scrollLeft !== antes;
  }
  const antesY = window.scrollY;
  if (y < BORDA + 40) window.scrollBy(0, -PASSO);
  else if (y > window.innerHeight - BORDA) window.scrollBy(0, PASSO);
  return rolou || window.scrollY !== antesY;
}

const alvoEm = (x: number, y: number) =>
  (document.elementFromPoint(x, y)?.closest("[data-solta]") as HTMLElement | null)?.dataset[
    "solta"
  ] ?? null;

export function ArrastarProvider<T>({
  onSoltar,
  children,
}: {
  onSoltar: (dado: T, alvo: string) => void;
  children: ReactNode;
}) {
  const [arrasto, setArrasto] = useState<Arrasto<T> | null>(null);
  const ref = useRef<Arrasto<T> | null>(null);
  const soltar = useRef(onSoltar);
  soltar.current = onSoltar;
  const clicouAposArrastar = useRef(false);

  const atualizar = useCallback((a: Arrasto<T> | null) => {
    ref.current = a;
    setArrasto(a);
  }, []);

  const iniciar = useCallback(
    (e: React.PointerEvent, dado: unknown, rotulo: string) => {
      if (e.button !== 0) return;
      const inicioX = e.clientX;
      const inicioY = e.clientY;
      const toque = e.pointerType !== "mouse";
      let timer: ReturnType<typeof setTimeout> | undefined;
      let ativo = false;
      let quadro = 0;
      const rolar = () => {
        const atual = ref.current;
        if (ativo && atual && rolarNaBorda(atual.x, atual.y)) {
          atualizar({ ...atual, alvo: alvoEm(atual.x, atual.y) });
        }
        if (ativo) quadro = requestAnimationFrame(rolar);
      };

      const comecar = (x: number, y: number) => {
        ativo = true;
        navigator.vibrate?.(15);
        atualizar({ dado: dado as T, rotulo, x, y, alvo: alvoEm(x, y) });
        quadro = requestAnimationFrame(rolar);
      };
      const mover = (ev: PointerEvent) => {
        if (!ativo) {
          const d = Math.hypot(ev.clientX - inicioX, ev.clientY - inicioY);
          if (toque) {
            if (d > TOLERANCIA_TOQUE) limpar(); // a swipe: let the page scroll
          } else if (d > DISTANCIA_MOUSE) comecar(ev.clientX, ev.clientY);
          return;
        }
        const atual = ref.current;
        if (atual)
          atualizar({
            ...atual,
            x: ev.clientX,
            y: ev.clientY,
            alvo: alvoEm(ev.clientX, ev.clientY),
          });
      };
      const bloquearRolagem = (ev: TouchEvent) => {
        if (ativo) ev.preventDefault();
      };
      const fim = () => {
        const atual = ref.current;
        if (ativo) {
          ativo = false;
          clicouAposArrastar.current = true;
          setTimeout(() => (clicouAposArrastar.current = false), 50);
          if (atual?.alvo) soltar.current(atual.dado, atual.alvo);
        }
        limpar();
      };
      function limpar() {
        clearTimeout(timer);
        cancelAnimationFrame(quadro);
        window.removeEventListener("pointermove", mover);
        window.removeEventListener("pointerup", fim);
        window.removeEventListener("pointercancel", cancelar);
        window.removeEventListener("touchmove", bloquearRolagem);
        atualizar(null);
      }
      function cancelar() {
        ativo = false;
        limpar();
      }
      if (toque) timer = setTimeout(() => comecar(inicioX, inicioY), SEGURAR_MS);
      window.addEventListener("pointermove", mover);
      window.addEventListener("pointerup", fim);
      window.addEventListener("pointercancel", cancelar);
      window.addEventListener("touchmove", bloquearRolagem, { passive: false });
    },
    [atualizar],
  );

  // A drag ends with a click on the card under the finger: swallow it.
  useEffect(() => {
    const engolir = (e: MouseEvent) => {
      if (clicouAposArrastar.current) {
        e.stopPropagation();
        e.preventDefault();
      }
    };
    window.addEventListener("click", engolir, true);
    return () => window.removeEventListener("click", engolir, true);
  }, []);

  return (
    <Ctx.Provider value={{ iniciar, alvo: arrasto?.alvo ?? null, arrastando: Boolean(arrasto) }}>
      <div className={cn(arrasto && "select-none [&_[data-rolagem-x]]:snap-none")}>{children}</div>
      {arrasto &&
        createPortal(
          <div
            className="pointer-events-none fixed z-[100] max-w-56 -translate-x-1/2 -translate-y-full rounded-md border bg-card px-2.5 py-1.5 text-xs font-medium shadow-lg"
            style={{ left: arrasto.x, top: arrasto.y - 8 }}
          >
            {arrasto.rotulo}
          </div>,
          document.body,
        )}
    </Ctx.Provider>
  );
}

/** Props for a draggable element (keep its onClick for the tap). */
export function useArrastavel(dado: unknown, rotulo: string, ativo = true) {
  const ctx = useContext(Ctx);
  return ctx && ativo
    ? {
        onPointerDown: (e: React.PointerEvent) => ctx.iniciar(e, dado, rotulo),
        onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
        style: { WebkitTouchCallout: "none" } as React.CSSProperties,
      }
    : {};
}

/** Whether the drop target `id` is under the dragged item (to highlight it). */
export function useAlvoArrasto(id: string) {
  const ctx = useContext(Ctx);
  return { sobre: ctx?.alvo === id, arrastando: Boolean(ctx?.arrastando) };
}
