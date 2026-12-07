import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  CalendarDays,
  CalendarRange,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Columns3,
  GripVertical,
  LayoutGrid,
  Loader2,
  MapPin,
  Plus,
  Send,
  TriangleAlert,
  Truck,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { CardGridSkeleton } from "@/components/app/card-grid-skeleton";
import { selectClass, TOM, TOM_STATUS_PROGRAMACAO } from "@/components/app/operacao-ui";
import { linhaDaOrdem } from "@/components/app/programacao-formulario";
import { useSalvarServicoVerificado } from "@/components/app/servico-verificado";
import { EnviarEquipesDialog } from "@/components/app/enviar-equipes-dialog";
import { ArrastarProvider, useAlvoArrasto, useArrastavel } from "@/components/app/arrastar";
import { useCurrentUser, useDataAction, useProgramacaoSemana, useSetores } from "@/hooks/use-data";
import {
  adicionarDias,
  avisosDaProgramacao,
  canExecutarOperacao,
  canGerirOperacao,
  dataCurtaBR,
  datasDoPeriodo,
  diasDoQuadro,
  hojeISO,
  inicioDaSemana,
  itensAProgramar,
  lerAlvo,
  linhaComEquipe,
  linhaDaLiberacao,
  linhaDoServico,
  linhasDoPeriodo,
  montarQuadro,
  nomesDosSetores,
  operacaoRepository,
  prazoDaOrdem,
  rotuloDiaQuadro,
  rotuloVeiculo,
  STATUS_PROGRAMACAO,
  validarPeriodo,
  type Equipe,
  type LiberacaoAProgramar,
  type LinhaProgramacao,
  type OrdemResumo,
  type ProgramacaoSemana,
  type Recursos,
  type ServicoProgramado,
  type ItemAProgramar,
  type AvisoProgramacao,
} from "@/lib/data";
import { cn } from "@/lib/utils";

type Modo = "equipes" | "pipeline";
type Busca = { data: string; setor: string; modo: Modo };

export const Route = createFileRoute("/_authenticated/planejamento/quadro")({
  validateSearch: (s: Record<string, unknown>): Busca => ({
    data:
      typeof s["data"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["data"])
        ? s["data"]
        : hojeISO(),
    setor: typeof s["setor"] === "string" ? s["setor"] : "",
    modo: s["modo"] === "pipeline" ? "pipeline" : "equipes",
  }),
  head: () => ({
    meta: [{ title: "Quadro da semana — Patty One" }, { name: "robots", content: "noindex" }],
  }),
  component: QuadroPage,
});

type Item = ItemAProgramar<OrdemResumo, LiberacaoAProgramar>;
/** What is being dragged. */
type Arrastado = { tipo: "servico"; id: string } | { tipo: "item"; chave: string };
/** What the "Programar" dialog starts with. */
type Programar = { chave: string; data: string; equipeId: string };

const RECURSOS_VAZIOS: Recursos = {
  colaboradores: [],
  veiculos: [],
  equipes: [],
  servicos: [],
  produtos: [],
};

/** The new service of an order or liberação on that day, with that team. */
function linhaDoItem(item: Item, data: string, equipe?: Equipe): LinhaProgramacao {
  const base =
    item.tipo === "ordem" ? linhaDaOrdem(item.ordem, data) : linhaDaLiberacao(item.liberacao, data);
  return equipe ? linhaComEquipe(base, equipe) : base;
}

/** "Avulsa": people and vehicle picked one by one, without a registered team. */
const AVULSA = "avulsa";

const proximaPosicao = (itens: ServicoProgramado[], data: string, setor: string) =>
  Math.max(0, ...itens.filter((s) => s.data === data && s.setor === setor).map((s) => s.posicao)) +
  1;

function QuadroPage() {
  const search = Route.useSearch();
  const navegar = Route.useNavigate();
  const { data: me } = useCurrentUser();
  const { data: setoresDb } = useSetores();
  const setores = nomesDosSetores(setoresDb);
  const inicio = inicioDaSemana(search.data);
  const fim = adicionarDias(inicio, 6);
  const { data: dados, isPending, error } = useProgramacaoSemana(inicio, fim);
  const [aberto, setAberto] = useState<ServicoProgramado | null>(null);
  const [programar, setProgramar] = useState<Programar | null>(null);
  const [ultimaEquipe, setUltimaEquipe] = useState("");
  const [enviar, setEnviar] = useState(false);
  const { salvar, dialogo } = useSalvarServicoVerificado(dados?.recursos ?? RECURSOS_VAZIOS);
  const podeGerir = canGerirOperacao(me);
  const hoje = hojeISO();
  const irPara = (data: string) => void navegar({ search: (a) => ({ ...a, data }) });

  const dias = useMemo(() => diasDoQuadro(inicio, dados?.itens), [inicio, dados]);
  const linhas = useMemo(
    () => (dados ? montarQuadro(dados.itens, dados.recursos.equipes, dias, search.setor) : []),
    [dados, dias, search.setor],
  );
  const itens = useMemo(
    () => (dados ? itensAProgramar(dados.ordensAProgramar, dados.liberacoesAProgramar) : []),
    [dados],
  );
  const servicoAberto =
    aberto &&
    (dados?.itens.find((s) => s.id === aberto.id) ??
      dados?.semBaixa.find((s) => s.id === aberto.id));
  const avisos = useMemo(
    () =>
      dados
        ? avisosDaProgramacao(
            {
              itens: dados.itens,
              semBaixa: dados.semBaixa,
              aProgramar: itens,
              prazos: dados.prazos,
            },
            hoje,
          )
        : [],
    [dados, itens, hoje],
  );

  async function programarDireto(item: Item, data: string, equipe: Equipe) {
    if (!dados) return;
    const linha = linhaDoItem(item, data, equipe);
    setUltimaEquipe(equipe.id);
    await salvar(
      linha,
      proximaPosicao(dados.itens, data, linha.setor),
      `${item.rotulo} programada para ${dataCurtaBR(data)} (${equipe.nome}).`,
    );
  }

  function soltar(dado: Arrastado, alvoTexto: string) {
    if (!dados) return;
    const alvo = lerAlvo(alvoTexto);
    if (!alvo) return;
    if (alvo.data < hoje) {
      toast.error("Não dá para programar num dia que já passou.");
      return;
    }
    const equipeAlvo = alvo.equipeId
      ? dados.recursos.equipes.find((e) => e.id === alvo.equipeId)
      : undefined;
    if (dado.tipo === "servico") {
      const s = dados.itens.find((x) => x.id === dado.id);
      if (!s) return;
      const trocaEquipe = Boolean(equipeAlvo && equipeAlvo.id !== s.equipeId);
      if (s.data === alvo.data && !trocaEquipe) return;
      const base = { ...linhaDoServico(s), data: alvo.data };
      const linha = trocaEquipe && equipeAlvo ? linhaComEquipe(base, equipeAlvo) : base;
      void salvar(
        linha,
        s.posicao,
        `Movido para ${dataCurtaBR(alvo.data)}${trocaEquipe ? ` (${equipeAlvo?.nome})` : ""}.`,
      );
      return;
    }
    const item = itens.find((i) => i.chave === dado.chave);
    if (!item) return;
    if (equipeAlvo) void programarDireto(item, alvo.data, equipeAlvo);
    else setProgramar({ chave: item.chave, data: alvo.data, equipeId: ultimaEquipe });
  }

  return (
    <>
      <PageHeader
        title="Quadro da semana"
        description="Arraste para programar: segure o cartão (no celular, mantenha o dedo um instante) e solte no dia ou na equipe. Toque num serviço para mudar a situação."
        action={
          <div className="flex flex-wrap gap-2">
            {podeGerir && dados && (
              <Button
                className="bg-emerald-600 text-white hover:bg-emerald-700"
                onClick={() => setEnviar(true)}
              >
                <Send />
                Enviar às equipes
              </Button>
            )}
            <Button variant="outline" asChild>
              <Link
                to="/planejamento/programacao"
                search={{ data: search.data, aba: "lancamento" }}
              >
                <CalendarRange />
                Programação do dia
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/planejamento" search={{ visao: "semanal", data: search.data }}>
                <CalendarDays />
                Cronograma
              </Link>
            </Button>
          </div>
        }
      />
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label="Semana anterior"
              onClick={() => irPara(adicionarDias(inicio, -7))}
            >
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="sm" onClick={() => irPara(hoje)}>
              Esta semana
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Próxima semana"
              onClick={() => irPara(adicionarDias(inicio, 7))}
            >
              <ChevronRight />
            </Button>
            <h2 className="ml-1 font-semibold">
              {dataCurtaBR(inicio).slice(0, 5)} a {dataCurtaBR(dias[dias.length - 1] ?? fim)}
            </h2>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="inline-flex rounded-lg border bg-muted p-1">
              {(
                [
                  ["equipes", "Por equipe", LayoutGrid],
                  ["pipeline", "Pipeline", Columns3],
                ] as const
              ).map(([modo, label, Icone]) => (
                <button
                  key={modo}
                  type="button"
                  aria-pressed={search.modo === modo}
                  onClick={() => void navegar({ search: (a) => ({ ...a, modo }) })}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition",
                    search.modo === modo
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icone className="size-4" />
                  {label}
                </button>
              ))}
            </div>
            <select
              aria-label="Setor"
              className={cn(selectClass, "min-w-0 flex-1 sm:w-48 sm:flex-none")}
              value={search.setor}
              onChange={(e) => void navegar({ search: (a) => ({ ...a, setor: e.target.value }) })}
            >
              <option value="">Todos os setores</option>
              {setores.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isPending ? (
          <CardGridSkeleton />
        ) : error ? (
          <EmptyState
            icon={LayoutGrid}
            title="Não foi possível abrir o quadro"
            description={error.message}
          />
        ) : (
          <ArrastarProvider<Arrastado> onSoltar={soltar}>
            <AvisosPainel
              avisos={avisos}
              onServico={setAberto}
              onItem={
                podeGerir
                  ? (item) =>
                      setProgramar({
                        chave: item.chave,
                        data: dias.includes(hoje) ? hoje : inicio,
                        equipeId: ultimaEquipe,
                      })
                  : undefined
              }
            />
            {search.modo === "pipeline" ? (
              <Pipeline
                dados={dados}
                dias={dias}
                setor={search.setor}
                hoje={hoje}
                itens={itens}
                podeGerir={podeGerir}
                onAbrir={setAberto}
                onProgramar={(item) =>
                  setProgramar({
                    chave: item.chave,
                    data: dias.includes(hoje) ? hoje : inicio,
                    equipeId: ultimaEquipe,
                  })
                }
              />
            ) : (
              <div className="space-y-5">
                {podeGerir && (
                  <AProgramarPainel
                    itens={itens}
                    hoje={hoje}
                    onProgramar={(item) =>
                      setProgramar({
                        chave: item.chave,
                        data: dias.includes(hoje) ? hoje : inicio,
                        equipeId: ultimaEquipe,
                      })
                    }
                  />
                )}
                {linhas.length === 0 ? (
                  <EmptyState
                    icon={UsersRound}
                    title="Nenhuma equipe neste setor"
                    description="Cadastre as equipes em Equipes de planejamento ou escolha outro setor."
                  />
                ) : (
                  <div data-rolagem-x className="overflow-x-auto rounded-xl border bg-card">
                    <table className="w-full min-w-[44rem] table-fixed border-collapse text-sm md:min-w-[56rem]">
                      <thead>
                        <tr className="bg-muted/60 text-xs text-muted-foreground">
                          <th className="sticky left-0 z-10 w-28 bg-muted p-2 text-left md:w-36">
                            Equipe
                          </th>
                          {dias.map((d) => (
                            <th
                              key={d}
                              className={cn(
                                "p-2 text-left font-medium capitalize",
                                d === hoje && "bg-primary/10 text-primary",
                              )}
                            >
                              <Link
                                to="/planejamento/programacao"
                                search={{ data: d, aba: "lancamento" }}
                                className="hover:underline"
                              >
                                {rotuloDiaQuadro(d)}
                              </Link>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {linhas.map((l) => (
                          <tr key={l.equipeId || "sem-equipe"} className="border-t align-top">
                            <th className="sticky left-0 z-10 bg-card p-2 text-left font-medium">
                              <span className="block truncate" title={l.titulo}>
                                {l.titulo}
                              </span>
                              {!search.setor && l.setor && (
                                <span className="block truncate text-xs font-normal text-muted-foreground">
                                  {l.setor}
                                </span>
                              )}
                            </th>
                            {dias.map((d) => (
                              <Celula
                                key={d}
                                id={podeGerir && d >= hoje ? `celula|${d}|${l.equipeId}` : null}
                                className={cn(
                                  "border-l p-1.5",
                                  d === hoje && "bg-primary/5",
                                  d < hoje && "bg-muted/30",
                                )}
                                as="td"
                              >
                                <div className="space-y-1">
                                  {l.dias[d]!.map((s) => (
                                    <CartaoServico
                                      key={s.id}
                                      servico={s}
                                      arrastavel={podeGerir}
                                      onAbrir={() => setAberto(s)}
                                    />
                                  ))}
                                  {podeGerir && l.equipeId && d >= hoje && (
                                    <button
                                      type="button"
                                      aria-label={`Programar para ${l.titulo} em ${rotuloDiaQuadro(d)}`}
                                      onClick={() =>
                                        setProgramar({ chave: "", data: d, equipeId: l.equipeId })
                                      }
                                      className="flex h-7 w-full items-center justify-center rounded-md border border-dashed text-muted-foreground hover:border-primary hover:text-primary"
                                    >
                                      <Plus className="size-3.5" />
                                    </button>
                                  )}
                                </div>
                              </Celula>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </ArrastarProvider>
        )}
        {dados && servicoAberto && (
          <ServicoDialog
            servico={servicoAberto}
            dados={dados}
            podeMover={podeGerir}
            podeMudarStatus={canExecutarOperacao(me)}
            onFechar={() => setAberto(null)}
          />
        )}
        {dados && programar && (
          <ProgramarDialog
            inicial={programar}
            dados={dados}
            itens={itens}
            dias={dias}
            onProgramado={setUltimaEquipe}
            onFechar={() => setProgramar(null)}
          />
        )}
        {dados && enviar && (
          <EnviarEquipesDialog
            servicos={dados.itens}
            dias={dias}
            diaInicial={
              dias.includes(adicionarDias(hoje, 1))
                ? adicionarDias(hoje, 1)
                : dias.includes(hoje)
                  ? hoje
                  : (dias[0] ?? inicio)
            }
            onFechar={() => setEnviar(false)}
          />
        )}
        {dialogo}
      </div>
    </>
  );
}

/** A drop target (`id` null = not droppable), highlighted while something is over it. */
function Celula({
  id,
  as: Tag = "div",
  className,
  children,
}: {
  id: string | null;
  as?: "div" | "td";
  className?: string;
  children: React.ReactNode;
}) {
  const { sobre, arrastando } = useAlvoArrasto(id ?? "");
  return (
    <Tag
      data-solta={id ?? undefined}
      className={cn(
        className,
        id && arrastando && "outline-1 outline-primary/30 outline-dashed",
        id && sobre && "bg-primary/15 outline-2 outline-primary outline-solid",
      )}
    >
      {children}
    </Tag>
  );
}

function CartaoServico({
  servico: s,
  arrastavel,
  mostrarEquipe = false,
  onAbrir,
}: {
  servico: ServicoProgramado;
  arrastavel: boolean;
  mostrarEquipe?: boolean;
  onAbrir: () => void;
}) {
  const arrastar = useArrastavel(
    { tipo: "servico", id: s.id } satisfies Arrastado,
    s.cliente || s.servico,
    arrastavel,
  );
  return (
    <button
      type="button"
      onClick={onAbrir}
      {...arrastar}
      className={cn(
        "block w-full rounded-md border px-2 py-1 text-left text-xs leading-snug",
        arrastavel && "cursor-grab touch-manipulation",
        TOM_STATUS_PROGRAMACAO[s.status],
      )}
    >
      <span className="block truncate font-medium text-foreground">
        {s.horaInicio && <span className="tabular-nums">{s.horaInicio.slice(0, 5)} </span>}
        {s.cliente || s.servico}
      </span>
      <span className="block truncate text-muted-foreground">
        {s.cliente ? s.servico : s.status}
        {s.ordemNumero ? ` · OP ${s.ordemNumero}` : ""}
      </span>
      {mostrarEquipe && (
        <span className="mt-0.5 block truncate text-[11px] font-medium text-foreground/70">
          {s.equipeNome || s.liderNome || "Sem equipe"}
        </span>
      )}
    </button>
  );
}

function CartaoItem({
  item,
  hoje,
  onProgramar,
}: {
  item: Item;
  hoje: string;
  onProgramar: () => void;
}) {
  const run = useDataAction();
  const [dispensando, setDispensando] = useState(false);
  const prazo = prazoDaOrdem(item.prazo, hoje);

  /** Out of the list right away, with "Desfazer" in the message. */
  async function jaFoiFeita(id: string) {
    setDispensando(true);
    const ok = await run(() => operacaoRepository.dispensarLiberacao(id).then(() => true));
    setDispensando(false);
    if (ok) {
      toast.success(`${item.rotulo} saiu da lista.`, {
        action: {
          label: "Desfazer",
          onClick: () =>
            void run(() => operacaoRepository.dispensarLiberacao(id, true), "Voltou para a lista."),
        },
      });
    }
  }

  const arrastar = useArrastavel(
    { tipo: "item", chave: item.chave } satisfies Arrastado,
    `${item.rotulo} · ${item.titulo}`,
  );
  return (
    <div
      {...arrastar}
      className="min-w-0 cursor-grab touch-manipulation overflow-hidden rounded-lg border bg-card p-2.5"
    >
      <div className="flex min-w-0 items-start gap-1.5">
        <GripVertical className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            <span className="text-primary">{item.rotulo}</span> · {item.titulo}
          </p>
          <p className="line-clamp-2 text-xs break-words text-muted-foreground">
            {[item.detalhe, item.local].filter(Boolean).join(" · ") || "—"}
          </p>
        </div>
      </div>
      <div className="mt-2 space-y-2 pl-5">
        <Badge variant="outline" className={TOM[prazo.tom]}>
          {prazo.texto}
        </Badge>
        <div className="flex gap-2">
          {item.tipo === "liberacao" && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 flex-1 px-2 text-xs"
              disabled={dispensando}
              onClick={() => void jaFoiFeita(item.liberacao.id)}
            >
              {dispensando ? <Loader2 className="animate-spin" /> : <CheckCheck />}
              Já foi feita
            </Button>
          )}
          <Button size="sm" className="h-8 flex-1 px-3" onClick={onProgramar}>
            Programar
          </Button>
        </div>
      </div>
    </div>
  );
}

const MAX_NO_AVISO = 8;

/** Late, unfinished and at-risk work at the top of the board; tap an entry to act on it. */
function AvisosPainel({
  avisos,
  onServico,
  onItem,
}: {
  avisos: AvisoProgramacao<ServicoProgramado, Item>[];
  onServico: (s: ServicoProgramado) => void;
  onItem: ((item: Item) => void) | undefined;
}) {
  const [aberto, setAberto] = useState<string | null>(null);
  if (!avisos.length) return null;
  return (
    <section className="mb-5 min-w-0 space-y-2 rounded-xl border bg-card p-3 sm:p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <TriangleAlert className="size-4 text-destructive" />
        Avisos
      </h3>
      <ul className="space-y-2">
        {avisos.map((a) => {
          const expandido = aberto === a.id;
          const total = a.servicos.length + a.itens.length;
          return (
            <li key={a.id} className={cn("rounded-lg border", TOM[a.tom])}>
              <button
                type="button"
                aria-expanded={expandido}
                onClick={() => setAberto(expandido ? null : a.id)}
                className="flex w-full items-start gap-2 px-2.5 py-2 text-left"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{a.titulo}</p>
                  {expandido && <p className="text-xs opacity-80">{a.detalhe}</p>}
                </div>
                <ChevronDown
                  className={cn("mt-0.5 size-4 shrink-0 transition", expandido && "rotate-180")}
                />
              </button>
              {expandido && (
                <ul className="space-y-1 border-t border-current/20 bg-card p-2 text-foreground">
                  {a.servicos.slice(0, MAX_NO_AVISO).map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => onServico(s)}
                        className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                      >
                        <span className="font-medium capitalize">{rotuloDiaQuadro(s.data)}</span>
                        {" · "}
                        <span className="break-words">
                          {[s.cliente, s.servico].filter(Boolean).join(" — ")}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {[s.equipeNome || s.liderNome || "Sem equipe", s.status].join(" · ")}
                        </span>
                      </button>
                    </li>
                  ))}
                  {a.itens.slice(0, MAX_NO_AVISO).map((i) => (
                    <li key={i.chave}>
                      <button
                        type="button"
                        disabled={!onItem}
                        onClick={() => onItem?.(i)}
                        className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:hover:bg-transparent"
                      >
                        <span className="font-medium">{i.rotulo}</span>
                        {" · "}
                        <span className="break-words">{i.titulo}</span>
                        <span className="block text-xs text-muted-foreground">
                          Entrega {i.prazo ? dataCurtaBR(i.prazo) : "—"}
                          {onItem ? " · toque para programar" : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                  {total > MAX_NO_AVISO * (a.servicos.length && a.itens.length ? 2 : 1) && (
                    <li className="px-2 py-1 text-xs text-muted-foreground">
                      e mais{" "}
                      {total -
                        Math.min(a.servicos.length, MAX_NO_AVISO) -
                        Math.min(a.itens.length, MAX_NO_AVISO)}
                      …
                    </li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AProgramarPainel({
  itens,
  hoje,
  onProgramar,
}: {
  itens: Item[];
  hoje: string;
  onProgramar: (item: Item) => void;
}) {
  const [todas, setTodas] = useState(false);
  if (!itens.length) return null;
  const visiveis = todas ? itens : itens.slice(0, 6);
  const vencidas = itens.filter((i) => prazoDaOrdem(i.prazo, hoje).tom === "perigo").length;
  return (
    <section className="min-w-0 space-y-2 rounded-xl border bg-card p-3 sm:p-4">
      <h3 className="flex flex-wrap items-center gap-2 font-semibold">
        <ClipboardList className="size-4 text-primary" />A programar ({itens.length})
        {vencidas > 0 && (
          <Badge variant="outline" className={TOM.perigo}>
            {vencidas} com prazo vencido
          </Badge>
        )}
      </h3>
      <p className="text-xs text-muted-foreground">
        Ordens de produção e liberações aprovadas que ainda não têm serviço programado. Arraste para
        o dia da equipe ou toque em Programar.
      </p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {visiveis.map((item, i) => (
          // On a phone only the first 3 until "Ver todas", so the board stays close.
          <li key={item.chave} className={cn("min-w-0", !todas && i >= 3 && "hidden sm:block")}>
            <CartaoItem item={item} hoje={hoje} onProgramar={() => onProgramar(item)} />
          </li>
        ))}
      </ul>
      {itens.length > 3 && (
        <Button
          variant="ghost"
          size="sm"
          className={cn(itens.length <= 6 && "sm:hidden")}
          onClick={() => setTodas((t) => !t)}
        >
          {todas ? "Mostrar menos" : `Ver todas (${itens.length})`}
        </Button>
      )}
    </section>
  );
}

function Pipeline({
  dados,
  dias,
  setor,
  hoje,
  itens,
  podeGerir,
  onAbrir,
  onProgramar,
}: {
  dados: ProgramacaoSemana;
  dias: string[];
  setor: string;
  hoje: string;
  itens: Item[];
  podeGerir: boolean;
  onAbrir: (s: ServicoProgramado) => void;
  onProgramar: (item: Item) => void;
}) {
  const porDia = (d: string) =>
    dados.itens
      .filter((s) => s.data === d && (!setor || s.setor === setor))
      .sort(
        (a, b) =>
          (a.equipeNome || "~").localeCompare(b.equipeNome || "~", "pt-BR") ||
          (a.horaInicio ?? "99").localeCompare(b.horaInicio ?? "99") ||
          a.posicao - b.posicao,
      );
  return (
    <div
      data-rolagem-x
      className="-mx-4 flex items-start snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-3 md:mx-0 md:snap-none md:px-0"
    >
      {podeGerir && (
        <section className="flex w-[85vw] shrink-0 snap-start flex-col rounded-xl border bg-muted/40 sm:w-72">
          <h3 className="flex items-center gap-2 border-b p-3 text-sm font-semibold">
            <ClipboardList className="size-4 text-primary" />A programar
            <Badge variant="secondary">{itens.length}</Badge>
          </h3>
          <div className="max-h-[70vh] space-y-2 overflow-y-auto p-2">
            {itens.length ? (
              itens.map((item) => (
                <CartaoItem
                  key={item.chave}
                  item={item}
                  hoje={hoje}
                  onProgramar={() => onProgramar(item)}
                />
              ))
            ) : (
              <p className="p-2 text-xs text-muted-foreground">Nada esperando programação.</p>
            )}
          </div>
        </section>
      )}
      {dias.map((d) => {
        const servicos = porDia(d);
        return (
          <Celula
            key={d}
            id={podeGerir && d >= hoje ? `dia|${d}` : null}
            className={cn(
              "flex w-[78vw] shrink-0 snap-start flex-col rounded-xl border bg-card sm:w-60",
              d === hoje && "border-primary/50",
              d < hoje && "opacity-70",
            )}
          >
            <h3
              className={cn(
                "flex items-center justify-between border-b p-3 text-sm font-semibold capitalize",
                d === hoje && "text-primary",
              )}
            >
              <Link
                to="/planejamento/programacao"
                search={{ data: d, aba: "lancamento" }}
                className="hover:underline"
              >
                {d === hoje ? "Hoje" : d === adicionarDias(hoje, 1) ? "Amanhã" : rotuloDiaQuadro(d)}
              </Link>
              <Badge variant="secondary">{servicos.length}</Badge>
            </h3>
            <div className="min-h-24 max-h-[70vh] flex-1 space-y-1.5 overflow-y-auto p-2">
              {servicos.map((s) => (
                <CartaoServico
                  key={s.id}
                  servico={s}
                  arrastavel={podeGerir}
                  mostrarEquipe
                  onAbrir={() => onAbrir(s)}
                />
              ))}
              {!servicos.length && d >= hoje && podeGerir && (
                <p className="py-6 text-center text-xs text-muted-foreground">Solte aqui</p>
              )}
            </div>
          </Celula>
        );
      })}
    </div>
  );
}

function ServicoDialog({
  servico: s,
  dados,
  podeMover,
  podeMudarStatus,
  onFechar,
}: {
  servico: ServicoProgramado;
  dados: ProgramacaoSemana;
  podeMover: boolean;
  podeMudarStatus: boolean;
  onFechar: () => void;
}) {
  const run = useDataAction();
  const { ocupado, salvar, dialogo } = useSalvarServicoVerificado(dados.recursos);
  const [data, setData] = useState(s.data);
  const [equipe, setEquipe] = useState(s.equipeId ?? "");
  const [mudando, setMudando] = useState(false);
  const equipes = dados.recursos.equipes.filter((e) => e.ativo || e.id === s.equipeId);
  const mudou = data !== s.data || equipe !== (s.equipeId ?? "");

  async function mover() {
    const base = { ...linhaDoServico(s), data };
    const eq = equipes.find((e) => e.id === equipe);
    const linha = eq && eq.id !== s.equipeId ? linhaComEquipe(base, eq) : base;
    if (await salvar(linha, s.posicao, `Movido para ${dataCurtaBR(data)}.`)) onFechar();
  }

  async function mudarStatus(status: (typeof STATUS_PROGRAMACAO)[number]) {
    setMudando(true);
    await run(() => operacaoRepository.mudarStatusServico(s.id, status), "Situação atualizada.");
    setMudando(false);
  }

  return (
    <Dialog open onOpenChange={(a) => !a && !ocupado && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{s.cliente || s.servico}</DialogTitle>
          <DialogDescription>
            {s.setor} · {rotuloDiaQuadro(s.data)}
            {s.ordemNumero ? ` · OP ${s.ordemNumero}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5 text-sm">
          {s.cliente && <p className="font-medium">{s.servico}</p>}
          {s.detalhamento && <p className="text-muted-foreground">{s.detalhamento}</p>}
          {s.local && (
            <p className="flex items-center gap-1.5">
              <MapPin className="size-4 shrink-0 text-muted-foreground" />
              {s.local}
            </p>
          )}
          {s.horaInicio && (
            <p className="flex items-center gap-1.5">
              <Clock3 className="size-4 shrink-0 text-muted-foreground" />
              {s.horaInicio.slice(0, 5)} às {s.horaFim?.slice(0, 5)}
            </p>
          )}
          {(s.equipeNome || s.liderNome) && (
            <p className="flex items-center gap-1.5">
              <UsersRound className="size-4 shrink-0 text-muted-foreground" />
              {[s.equipeNome, s.liderNome, ...s.ajudantes.map((a) => a.nome)]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {s.veiculoNome && (
            <p className="flex items-center gap-1.5">
              <Truck className="size-4 shrink-0 text-muted-foreground" />
              {s.veiculoNome}
            </p>
          )}
          {s.reagendamentos > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-400">
              Reagendado {s.reagendamentos} {s.reagendamentos === 1 ? "vez" : "vezes"} (data
              original {dataCurtaBR(s.dataOriginal)}).
            </p>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">Situação</p>
          <div className="flex flex-wrap gap-1.5">
            {STATUS_PROGRAMACAO.map((st) => (
              <button
                key={st}
                type="button"
                disabled={!podeMudarStatus || mudando || st === s.status}
                aria-pressed={st === s.status}
                onClick={() => void mudarStatus(st)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs disabled:cursor-default",
                  st === s.status ? TOM_STATUS_PROGRAMACAO[st] : "text-muted-foreground",
                  podeMudarStatus && st !== s.status && "hover:border-primary hover:text-primary",
                )}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {podeMover && (
          <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
            <p className="text-sm font-medium sm:col-span-2">Mover</p>
            <label className="text-xs font-medium">
              Dia
              <Input
                type="date"
                className="mt-1"
                value={data}
                onChange={(e) => e.target.value && setData(e.target.value)}
              />
            </label>
            <label className="text-xs font-medium">
              Equipe
              <select
                className={cn(selectClass, "mt-1")}
                value={equipe}
                onChange={(e) => setEquipe(e.target.value)}
              >
                {!s.equipeId && <option value="">Sem equipe</option>}
                {equipes.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome} — {e.setor}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" asChild>
            <Link to="/planejamento/programacao" search={{ data: s.data, aba: "lancamento" }}>
              Abrir o dia
            </Link>
          </Button>
          {podeMover && (
            <Button disabled={!mudou || ocupado} onClick={() => void mover()}>
              {ocupado && <Loader2 className="animate-spin" />}
              Mover
            </Button>
          )}
        </DialogFooter>
        {dialogo}
      </DialogContent>
    </Dialog>
  );
}

function ProgramarDialog({
  inicial,
  dados,
  itens,
  dias,
  onProgramado,
  onFechar,
}: {
  inicial: Programar;
  dados: ProgramacaoSemana;
  itens: Item[];
  dias: string[];
  onProgramado: (equipeId: string) => void;
  onFechar: () => void;
}) {
  const { ocupado, salvar, dialogo } = useSalvarServicoVerificado(dados.recursos);
  const [chave, setChave] = useState(inicial.chave);
  const [data, setData] = useState(inicial.data);
  const equipesAtivas = dados.recursos.equipes.filter((e) => e.ativo);
  const daEquipe = (id: string) => {
    const eq = equipesAtivas.find((e) => e.id === id);
    const membros = eq?.colaboradores.map((c) => c.id) ?? [];
    return {
      lider: membros[0] ?? "",
      ajudantes: membros.slice(1),
      veiculo: eq?.veiculos[0]?.id ?? "",
      setor: eq?.setor ?? "",
    };
  };
  const [equipeId, setEquipeId] = useState(inicial.equipeId);
  const [pessoas, setPessoas] = useState(() => daEquipe(inicial.equipeId));
  const [alterarPessoas, setAlterarPessoas] = useState(false);
  const { data: setoresDb } = useSetores();
  const setores = nomesDosSetores(setoresDb);
  const [horaInicio, setHoraInicio] = useState("");
  const [horaFim, setHoraFim] = useState("");
  const [variosDias, setVariosDias] = useState(false);
  const [ate, setAte] = useState("");
  const [sabado, setSabado] = useState(false);
  const [domingo, setDomingo] = useState(false);
  const equipes = equipesAtivas;
  const avulsa = equipeId === AVULSA;
  const colaboradores = dados.recursos.colaboradores.filter((c) => c.ativo);
  const veiculos = dados.recursos.veiculos.filter((v) => v.ativo);
  const nomeColab = (id: string) => colaboradores.find((c) => c.id === id)?.nome ?? "";
  const item = itens.find((i) => i.chave === chave);
  const datas = variosDias ? datasDoPeriodo(data, ate, { sabado, domingo }) : [data];
  const erroPeriodo = variosDias ? validarPeriodo(data, ate, { sabado, domingo }) : null;
  const equipe = equipes.find((e) => e.id === equipeId);
  const horarioInvalido =
    Boolean(horaInicio) !== Boolean(horaFim) || Boolean(horaInicio && horaFim <= horaInicio);

  function escolherEquipe(id: string) {
    setEquipeId(id);
    if (id === AVULSA) {
      setAlterarPessoas(true);
      setPessoas((p) => ({ ...p, setor: p.setor || equipe?.setor || "" }));
    } else setPessoas(daEquipe(id));
  }

  const semEquipe = !equipe && !avulsa;
  const semSetor = !pessoas.setor;

  async function confirmar() {
    if (!item || semEquipe || semSetor) return;
    const linha: LinhaProgramacao = {
      ...linhaDoItem(item, data),
      equipeId: equipe?.id ?? "",
      liderId: pessoas.lider,
      ajudantes: pessoas.ajudantes.filter((a) => a !== pessoas.lider),
      veiculoId: pessoas.veiculo,
      setor: pessoas.setor,
      horaInicio,
      horaFim,
    };
    const ok = await salvar(
      linhasDoPeriodo(linha, datas),
      (d) => proximaPosicao(dados.itens, d, linha.setor),
      datas.length > 1
        ? `${item.rotulo} programada em ${datas.length} dias (${dataCurtaBR(datas[0]!).slice(0, 5)} a ${dataCurtaBR(datas[datas.length - 1]!).slice(0, 5)}).`
        : `${item.rotulo} programada para ${dataCurtaBR(data)}.`,
    );
    if (ok) {
      if (equipe) onProgramado(equipe.id);
      onFechar();
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && !ocupado && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Programar</DialogTitle>
          <DialogDescription>
            O serviço entra na programação do dia com o líder, os ajudantes e o veículo da equipe.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm font-medium">
            Ordem ou liberação
            <select
              className={cn(selectClass, "mt-1")}
              value={chave}
              onChange={(e) => setChave(e.target.value)}
            >
              <option value="">Escolha…</option>
              {itens.map((i) => (
                <option key={i.chave} value={i.chave}>
                  {i.rotulo} · {i.titulo}
                  {i.prazo ? ` · prazo ${dataCurtaBR(i.prazo).slice(0, 5)}` : ""}
                </option>
              ))}
            </select>
          </label>
          {item && (item.detalhe || item.local) && (
            <p className="rounded-lg bg-muted p-2 text-xs text-muted-foreground">
              {[item.detalhe, item.local].filter(Boolean).join(" · ")}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              Dia
              <select
                className={cn(selectClass, "mt-1 capitalize")}
                value={dias.includes(data) ? data : ""}
                onChange={(e) => e.target.value && setData(e.target.value)}
              >
                {!dias.includes(data) && <option value="">{dataCurtaBR(data)}</option>}
                {dias.map((d) => (
                  <option key={d} value={d}>
                    {rotuloDiaQuadro(d)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              Outra data
              <Input
                type="date"
                className="mt-1"
                value={data}
                onChange={(e) => e.target.value && setData(e.target.value)}
              />
            </label>
          </div>
          <label className="block text-sm font-medium">
            Equipe
            <select
              className={cn(selectClass, "mt-1")}
              value={equipeId}
              onChange={(e) => escolherEquipe(e.target.value)}
            >
              <option value="">Escolha a equipe…</option>
              {equipes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome} — {e.setor}
                </option>
              ))}
              <option value={AVULSA}>Avulsa (escolher as pessoas)</option>
            </select>
          </label>
          {(equipe || avulsa) && (
            <div className="space-y-2 rounded-lg border p-3 text-sm">
              {!alterarPessoas ? (
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                    {[nomeColab(pessoas.lider), ...pessoas.ajudantes.map(nomeColab)]
                      .filter(Boolean)
                      .join(", ") || "Sem pessoas"}
                    {pessoas.veiculo &&
                      ` · ${rotuloVeiculo(veiculos.find((v) => v.id === pessoas.veiculo) ?? { placa: "" })}`}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 shrink-0 px-2 text-xs"
                    onClick={() => setAlterarPessoas(true)}
                  >
                    Alterar pessoas
                  </Button>
                </div>
              ) : (
                <>
                  <label className="block text-xs font-medium">
                    Setor
                    <select
                      className={cn(selectClass, "mt-1")}
                      value={pessoas.setor}
                      onChange={(e) => setPessoas((p) => ({ ...p, setor: e.target.value }))}
                    >
                      <option value="">Escolha o setor…</option>
                      {setores.map((st) => (
                        <option key={st}>{st}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium">
                    Líder
                    <select
                      className={cn(selectClass, "mt-1")}
                      value={pessoas.lider}
                      onChange={(e) =>
                        setPessoas((p) => ({
                          ...p,
                          lider: e.target.value,
                          ajudantes: p.ajudantes.filter((a) => a !== e.target.value),
                        }))
                      }
                    >
                      <option value="">Sem líder</option>
                      {colaboradores.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                  <fieldset className="text-xs font-medium">
                    <legend>Ajudantes</legend>
                    <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-md border p-2">
                      {colaboradores
                        .filter((c) => c.id !== pessoas.lider)
                        .map((c) => (
                          <label key={c.id} className="flex items-center gap-2 py-0.5 font-normal">
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              checked={pessoas.ajudantes.includes(c.id)}
                              onChange={(e) =>
                                setPessoas((p) => ({
                                  ...p,
                                  ajudantes: e.target.checked
                                    ? [...p.ajudantes, c.id]
                                    : p.ajudantes.filter((a) => a !== c.id),
                                }))
                              }
                            />
                            {c.nome}
                          </label>
                        ))}
                      {!colaboradores.length && (
                        <p className="font-normal text-muted-foreground">
                          Nenhum funcionário cadastrado.
                        </p>
                      )}
                    </div>
                  </fieldset>
                  <label className="block text-xs font-medium">
                    Veículo
                    <select
                      className={cn(selectClass, "mt-1")}
                      value={pessoas.veiculo}
                      onChange={(e) => setPessoas((p) => ({ ...p, veiculo: e.target.value }))}
                    >
                      <option value="">Sem veículo</option>
                      {veiculos.map((v) => (
                        <option key={v.id} value={v.id}>
                          {rotuloVeiculo(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-xs font-normal text-muted-foreground">
                    Funcionário novo? Cadastre em{" "}
                    <Link to="/planejamento/catalogos" className="text-primary underline">
                      Produtos, serviços e colaboradores
                    </Link>
                    .
                  </p>
                </>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              Início (opcional)
              <Input
                type="time"
                className="mt-1"
                value={horaInicio}
                onChange={(e) => setHoraInicio(e.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Fim
              <Input
                type="time"
                className="mt-1"
                value={horaFim}
                onChange={(e) => setHoraFim(e.target.value)}
              />
            </label>
          </div>
          {horarioInvalido && (
            <p className="text-xs text-destructive">
              Preencha início e fim (o fim depois do início), ou deixe os dois vazios.
            </p>
          )}
          <div className="space-y-2 rounded-lg bg-muted/50 p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={variosDias}
                onChange={(e) => setVariosDias(e.target.checked)}
              />
              Vários dias (de / até)
            </label>
            {variosDias && (
              <>
                <label className="block text-sm font-medium">
                  Até
                  <Input
                    type="date"
                    className="mt-1"
                    min={data}
                    value={ate}
                    onChange={(e) => setAte(e.target.value)}
                  />
                </label>
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={sabado}
                      onChange={(e) => setSabado(e.target.checked)}
                    />
                    Incluir sábados
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={domingo}
                      onChange={(e) => setDomingo(e.target.checked)}
                    />
                    Incluir domingos
                  </label>
                </div>
                <p className="text-xs text-muted-foreground">
                  {erroPeriodo ??
                    `Entra em ${datas.length} dia(s): ${datas
                      .slice(0, 6)
                      .map((d) => dataCurtaBR(d).slice(0, 5))
                      .join(", ")}${datas.length > 6 ? "…" : ""}. Cada dia recebe a sua baixa.`}
                </p>
              </>
            )}
          </div>
          {!itens.length && (
            <p className="text-xs text-muted-foreground">
              Nada esperando programação. Para um serviço sem ordem nem liberação, use a{" "}
              <Link
                to="/planejamento/programacao"
                search={{ data, aba: "lancamento" }}
                className="text-primary underline"
              >
                programação do dia
              </Link>
              .
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={ocupado} onClick={onFechar}>
            Cancelar
          </Button>
          <Button
            disabled={
              !item || semEquipe || semSetor || horarioInvalido || Boolean(erroPeriodo) || ocupado
            }
            onClick={() => void confirmar()}
          >
            {ocupado && <Loader2 className="animate-spin" />}
            Programar
          </Button>
        </DialogFooter>
        {dialogo}
      </DialogContent>
    </Dialog>
  );
}
