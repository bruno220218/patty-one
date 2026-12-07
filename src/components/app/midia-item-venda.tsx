import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, MapPin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCalendarioBissemanas, usePontosMidia, useTiposMidia } from "@/hooks/use-data";
import {
  codigoBissemana,
  conflitosPorData,
  descricaoComProduto,
  diaMes,
  hojeISO,
  midiaRepository,
  ocupacaoParaVenda,
  produtoPorBissemana,
  type ItemForm,
  type PontoMidia,
} from "@/lib/data";
import { cn } from "@/lib/utils";

/** How many bi-weeks ahead the Outdoor picker offers. */
const BISSEMANAS_A_FRENTE = 26;

/** Every type with "outdoor" in its name ("Outdoor exclusivo"…) is sold by bi-week (0066). */
const ehOutdoor = (p: PontoMidia | undefined) => !!p && produtoPorBissemana(p.tipoNome);
const rotuloPonto = (p: PontoMidia) => `${p.codigo ? `${p.codigo} — ` : ""}${p.nome}`;

/**
 * Mídia OOH fields of a sale item (0065): the point comes from the Mapeamento cadastro; Outdoor
 * picks official bi-weeks (seeing what other sales and hand marks hold), the other types pick
 * dates. Ocupado by someone else is blocked (also in the database); Reservado only warns.
 * Old items with a free-text point keep working until a registered point is chosen.
 */
export function MidiaItemVenda({
  item,
  indice,
  disabled,
  minhas,
  onChange,
}: {
  item: ItemForm;
  indice: number;
  disabled: boolean;
  /** This sale and its linked proposta/pedido: they don't count as conflicts. */
  minhas: (string | null | undefined)[];
  onChange: (p: Partial<ItemForm>) => void;
}) {
  const pontosQ = usePontosMidia().data;
  const pontos = useMemo(() => pontosQ ?? [], [pontosQ]);
  const calendario = useCalendarioBissemanas().data ?? [];
  const tipos = useTiposMidia().data ?? [];
  const ponto = pontos.find((p) => p.id === item.pontoId);
  const ocupacao = useQuery({
    queryKey: ["midia", "ocupacao-ponto", item.pontoId],
    queryFn: () => midiaRepository.ocupacaoDoPonto(item.pontoId!),
    enabled: !!item.pontoId,
  });
  const [busca, setBusca] = useState("");
  const [trocando, setTrocando] = useState(false);

  const opcoes = useMemo(() => {
    const t = busca.trim().toLowerCase();
    if (t.length < 2) return [];
    return pontos
      .filter((p) => p.status !== "Inativo")
      .filter((p) =>
        `${p.codigo} ${p.nome} ${p.endereco} ${p.bairro} ${p.cidade}`.toLowerCase().includes(t),
      )
      .slice(0, 8);
  }, [pontos, busca]);

  function escolher(p: PontoMidia) {
    setTrocando(false);
    setBusca("");
    onChange({
      pontoId: p.id,
      ponto: rotuloPonto(p),
      // The product (the point's type) starts the description, as in the Patty proposals.
      descricao: descricaoComProduto(item.descricao, p.tipoNome, [
        ...tipos.map((t) => t.nome),
        p.tipoNome,
      ]),
      bissemanas: ehOutdoor(p) ? [] : null,
      ...(ehOutdoor(p) ? { periodoInicio: "", periodoFim: "" } : {}),
    });
  }

  const outdoor = ehOutdoor(ponto);
  const selecionadas = new Set(item.bissemanas ?? []);
  const mapa = useMemo(
    () => ocupacaoParaVenda(ocupacao.data?.vendas ?? [], ocupacao.data?.manuais ?? [], minhas),
    [ocupacao.data, minhas],
  );
  const hoje = hojeISO();
  const ofertas = useMemo(() => {
    const futuras = calendario.filter((b) => b.fim >= hoje).slice(0, BISSEMANAS_A_FRENTE);
    const extras = calendario.filter(
      (b) => selecionadas.has(codigoBissemana(b)) && !futuras.includes(b),
    );
    return [...extras, ...futuras];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendario, hoje, item.bissemanas]);

  function alternarBissemana(codigo: number) {
    const novas = new Set(selecionadas);
    if (novas.has(codigo)) novas.delete(codigo);
    else novas.add(codigo);
    const lista = [...novas].sort((a, b) => a - b);
    const bs = calendario.filter((b) => novas.has(codigoBissemana(b)));
    onChange({
      bissemanas: lista,
      periodoInicio: bs[0]?.inicio ?? "",
      periodoFim: bs.at(-1)?.fim ?? "",
    });
  }

  // ---- No registered point yet (new item, or an old one with free text) ----
  if (!item.pontoId || trocando) {
    return (
      <div className="space-y-2 md:col-span-12">
        <div className="relative">
          <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={`Ponto do item ${indice + 1}`}
            placeholder="Buscar ponto do Mapeamento (código, nome ou endereço)"
            className="pl-9"
            // "Trocar ponto" opens the search ready to type.
            autoFocus={trocando}
            value={busca}
            disabled={disabled}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        {opcoes.length > 0 && (
          <ul className="max-h-64 overflow-y-auto rounded-md border bg-popover text-sm shadow-sm">
            {opcoes.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left hover:bg-muted"
                  onClick={() => escolher(p)}
                >
                  <span className="font-medium">{rotuloPonto(p)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {p.tipoNome}
                    {p.endereco && ` · ${p.endereco}`}
                    {p.bairro && ` · ${p.bairro}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {busca.trim().length >= 2 && !opcoes.length && (
          <p className="text-xs text-muted-foreground">Nenhum ponto com esse texto.</p>
        )}
        {trocando ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => setTrocando(false)}>
            Manter o ponto atual
          </Button>
        ) : (
          item.ponto && (
            <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="size-3.5" />
              Ponto antigo em texto livre: “{item.ponto}”
              {item.periodoInicio && ` (${diaMes(item.periodoInicio)}–${diaMes(item.periodoFim)})`}.
              Não marca ocupação; escolha o ponto do cadastro para marcar.
            </p>
          )
        )}
      </div>
    );
  }

  // ---- Registered point ----
  const reservadasEscolhidas = [...selecionadas]
    .map((c) => ({ c, o: mapa.get(c) }))
    .filter((x) => x.o);
  const conflitos =
    !outdoor && ocupacao.data
      ? conflitosPorData(ocupacao.data.vendas, item.periodoInicio, item.periodoFim, minhas)
      : [];

  return (
    <div className="space-y-2 md:col-span-12">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <MapPin className="size-4 text-primary" />
        <span className="font-medium">{ponto ? rotuloPonto(ponto) : item.ponto}</span>
        {ponto && <span className="text-muted-foreground">· {ponto.tipoNome}</span>}
        {!disabled && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7"
            onClick={() => setTrocando(true)}
          >
            <X className="size-3.5" />
            Trocar ponto
          </Button>
        )}
      </div>

      {outdoor ? (
        <>
          <p className="text-xs text-muted-foreground">
            Escolha as bi-semanas. Vermelho: ocupado por outro pedido (não dá). Amarelo: reservado
            por outra proposta (pode, mas quem virar pedido primeiro fica com o ponto).
          </p>
          <div
            role="group"
            aria-label={`Bi-semanas do item ${indice + 1}`}
            className="flex flex-wrap gap-1.5"
          >
            {ofertas.map((b) => {
              const codigo = codigoBissemana(b);
              const o = mapa.get(codigo);
              const sel = selecionadas.has(codigo);
              const ocupada = o?.status === "Ocupado";
              return (
                <button
                  key={codigo}
                  type="button"
                  disabled={disabled || (ocupada && !sel)}
                  title={o ? `${o.status}: ${o.quem.join(" · ")}` : "Livre"}
                  // Screen readers hear which bi-week it is, not only its situation.
                  aria-label={`B${b.codigoSige}, ${diaMes(b.inicio)} a ${diaMes(b.fim)}, ${
                    o ? `${o.status.toLowerCase()}: ${o.quem.join(" · ")}` : "livre"
                  }`}
                  aria-pressed={sel}
                  onClick={() => alternarBissemana(codigo)}
                  className={cn(
                    "rounded-md border px-2 py-1 text-left text-xs leading-tight disabled:cursor-not-allowed",
                    sel
                      ? "border-primary bg-primary text-primary-foreground"
                      : ocupada
                        ? "border-destructive/40 bg-destructive/10 text-destructive opacity-70"
                        : o
                          ? "border-amber-400/60 bg-amber-400/15 text-amber-700 dark:text-amber-400"
                          : "hover:bg-muted",
                  )}
                >
                  <span className="font-semibold">B{b.codigoSige}</span>
                  <span className="block">
                    {diaMes(b.inicio)}–{diaMes(b.fim)}
                  </span>
                </button>
              );
            })}
          </div>
          {selecionadas.size === 0 && (
            <p className="text-xs text-destructive">Escolha pelo menos uma bi-semana.</p>
          )}
          {reservadasEscolhidas.map(({ c, o }) => (
            <p
              key={c}
              className={cn(
                "flex items-center gap-1.5 text-xs",
                o!.status === "Ocupado" ? "text-destructive" : "text-amber-700 dark:text-amber-400",
              )}
            >
              <AlertTriangle className="size-3.5 shrink-0" />B
              {calendario.find((b) => codigoBissemana(b) === c)?.codigoSige ?? c % 100}:{" "}
              {o!.status === "Ocupado" ? "ocupada" : "reservada"} por {o!.quem.join(" · ")}
            </p>
          ))}
        </>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm">
              De
              <Input
                type="date"
                aria-label={`Início do período do item ${indice + 1}`}
                value={item.periodoInicio}
                disabled={disabled}
                onChange={(e) => onChange({ periodoInicio: e.target.value })}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              até
              <Input
                type="date"
                aria-label={`Fim do período do item ${indice + 1}`}
                value={item.periodoFim}
                disabled={disabled}
                onChange={(e) => onChange({ periodoFim: e.target.value })}
              />
            </label>
          </div>
          {conflitos.map((c, k) => (
            <p
              key={k}
              className={cn(
                "flex items-center gap-1.5 text-xs",
                c.status === "Ocupado" ? "text-destructive" : "text-amber-700 dark:text-amber-400",
              )}
            >
              <AlertTriangle className="size-3.5 shrink-0" />
              {c.status === "Ocupado" ? "Ocupado" : "Reservado"} de {diaMes(c.inicio)} a{" "}
              {diaMes(c.fim)}: {c.quem}
              {c.status === "Ocupado" && " — escolha outras datas"}
            </p>
          ))}
        </>
      )}
    </div>
  );
}
