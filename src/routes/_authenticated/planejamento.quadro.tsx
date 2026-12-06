import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  LayoutGrid,
  Loader2,
  MapPin,
  Plus,
  Truck,
  UsersRound,
} from "lucide-react";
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
import { useCurrentUser, useDataAction, useProgramacaoSemana, useSetores } from "@/hooks/use-data";
import {
  adicionarDias,
  canExecutarOperacao,
  canGerirOperacao,
  dataCurtaBR,
  diasDoQuadro,
  hojeISO,
  inicioDaSemana,
  linhaComEquipe,
  linhaDoServico,
  montarQuadro,
  nomesDosSetores,
  operacaoRepository,
  prazoDaOrdem,
  rotuloDiaQuadro,
  STATUS_PROGRAMACAO,
  type OrdemResumo,
  type ProgramacaoSemana,
  type ServicoProgramado,
} from "@/lib/data";
import { cn } from "@/lib/utils";

type Busca = { data: string; setor: string };

export const Route = createFileRoute("/_authenticated/planejamento/quadro")({
  validateSearch: (s: Record<string, unknown>): Busca => ({
    data:
      typeof s["data"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["data"])
        ? s["data"]
        : hojeISO(),
    setor: typeof s["setor"] === "string" ? s["setor"] : "",
  }),
  head: () => ({
    meta: [{ title: "Quadro da semana — Patty One" }, { name: "robots", content: "noindex" }],
  }),
  component: QuadroPage,
});

/** What the "Programar" dialog starts with: an order, and/or a day and team (cell "+"). */
type Programar = { ordemId: string; data: string; equipeId: string };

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
  const podeGerir = canGerirOperacao(me);
  const hoje = hojeISO();
  const irPara = (data: string) => void navegar({ search: (a) => ({ ...a, data }) });

  const dias = useMemo(() => diasDoQuadro(inicio, dados?.itens), [inicio, dados]);
  const linhas = useMemo(
    () => (dados ? montarQuadro(dados.itens, dados.recursos.equipes, dias, search.setor) : []),
    [dados, dias, search.setor],
  );
  const servicoAberto = aberto && dados?.itens.find((s) => s.id === aberto.id);

  return (
    <>
      <PageHeader
        title="Quadro da semana"
        description="Cada equipe numa linha e os dias da semana nas colunas. Toque num serviço para mudar a situação ou mover para outro dia ou equipe."
        action={
          <div className="flex flex-wrap gap-2">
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
          <select
            aria-label="Setor"
            className={cn(selectClass, "w-52")}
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

        {isPending ? (
          <CardGridSkeleton />
        ) : error ? (
          <EmptyState
            icon={LayoutGrid}
            title="Não foi possível abrir o quadro"
            description={error.message}
          />
        ) : (
          <>
            {podeGerir && (
              <OrdensAProgramar
                ordens={dados.ordensAProgramar}
                hoje={hoje}
                onProgramar={(o) =>
                  setProgramar({
                    ordemId: o.id,
                    data: dias.includes(hoje) ? hoje : inicio,
                    equipeId: "",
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
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full min-w-[56rem] table-fixed border-collapse text-sm">
                  <thead>
                    <tr className="bg-muted/60 text-xs text-muted-foreground">
                      <th className="sticky left-0 z-10 w-36 bg-muted p-2 text-left">Equipe</th>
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
                          <td
                            key={d}
                            className={cn(
                              "border-l p-1.5",
                              d === hoje && "bg-primary/5",
                              d < hoje && "bg-muted/30",
                            )}
                          >
                            <div className="space-y-1">
                              {l.dias[d]!.map((s) => (
                                <CartaoServico
                                  key={s.id}
                                  servico={s}
                                  onAbrir={() => setAberto(s)}
                                />
                              ))}
                              {podeGerir && l.equipeId && d >= hoje && (
                                <button
                                  type="button"
                                  aria-label={`Programar para ${l.titulo} em ${rotuloDiaQuadro(d)}`}
                                  onClick={() =>
                                    setProgramar({ ordemId: "", data: d, equipeId: l.equipeId })
                                  }
                                  className="flex h-7 w-full items-center justify-center rounded-md border border-dashed text-muted-foreground hover:border-primary hover:text-primary"
                                >
                                  <Plus className="size-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {servicoAberto && (
              <ServicoDialog
                servico={servicoAberto}
                dados={dados}
                podeMover={podeGerir}
                podeMudarStatus={canExecutarOperacao(me)}
                onFechar={() => setAberto(null)}
              />
            )}
            {programar && (
              <ProgramarDialog
                inicial={programar}
                dados={dados}
                dias={dias}
                onFechar={() => setProgramar(null)}
              />
            )}
          </>
        )}
      </div>
    </>
  );
}

function CartaoServico({
  servico: s,
  onAbrir,
}: {
  servico: ServicoProgramado;
  onAbrir: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onAbrir}
      className={cn(
        "block w-full rounded-md border px-2 py-1 text-left text-xs leading-snug",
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
    </button>
  );
}

function OrdensAProgramar({
  ordens,
  hoje,
  onProgramar,
}: {
  ordens: OrdemResumo[];
  hoje: string;
  onProgramar: (o: OrdemResumo) => void;
}) {
  const [todas, setTodas] = useState(false);
  if (!ordens.length) return null;
  const visiveis = todas ? ordens : ordens.slice(0, 6);
  const atrasadas = ordens.filter((o) => prazoDaOrdem(o.dataPrevista, hoje).tom === "perigo");
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <h3 className="flex flex-wrap items-center gap-2 font-semibold">
        <ClipboardList className="size-4 text-primary" />
        Ordens a programar ({ordens.length})
        {atrasadas.length > 0 && (
          <Badge variant="outline" className={TOM.perigo}>
            {atrasadas.length} com prazo vencido
          </Badge>
        )}
      </h3>
      <p className="text-xs text-muted-foreground">
        Ordens abertas sem serviço programado de hoje em diante. Toque em Programar para escolher o
        dia e a equipe.
      </p>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {visiveis.map((o) => {
          const prazo = prazoDaOrdem(o.dataPrevista, hoje);
          return (
            <li key={o.id} className="flex items-start gap-2 rounded-lg border p-2.5">
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium">
                  OP {o.numero} · {o.clienteNome || o.descricao}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {o.servicoNome || o.descricao}
                  {o.localInstalacao ? ` · ${o.localInstalacao}` : ""}
                </p>
                <Badge variant="outline" className={cn("mt-1", TOM[prazo.tom])}>
                  {prazo.texto}
                </Badge>
              </div>
              <Button size="sm" onClick={() => onProgramar(o)}>
                Programar
              </Button>
            </li>
          );
        })}
      </ul>
      {ordens.length > 6 && (
        <Button variant="ghost" size="sm" onClick={() => setTodas((t) => !t)}>
          {todas ? "Mostrar menos" : `Ver todas (${ordens.length})`}
        </Button>
      )}
    </section>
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
  dias,
  onFechar,
}: {
  inicial: Programar;
  dados: ProgramacaoSemana;
  dias: string[];
  onFechar: () => void;
}) {
  const { ocupado, salvar, dialogo } = useSalvarServicoVerificado(dados.recursos);
  const [ordemId, setOrdemId] = useState(inicial.ordemId);
  const [data, setData] = useState(inicial.data);
  const [equipeId, setEquipeId] = useState(inicial.equipeId);
  const [horaInicio, setHoraInicio] = useState("");
  const [horaFim, setHoraFim] = useState("");
  const equipes = dados.recursos.equipes.filter((e) => e.ativo);
  const ordem = dados.ordensAProgramar.find((o) => o.id === ordemId);
  const equipe = equipes.find((e) => e.id === equipeId);
  const horarioInvalido =
    Boolean(horaInicio) !== Boolean(horaFim) || (horaInicio && horaFim <= horaInicio);

  async function confirmar() {
    if (!ordem || !equipe) return;
    const linha = {
      ...linhaComEquipe(linhaDaOrdem(ordem, data), equipe),
      horaInicio,
      horaFim,
    };
    const noDia = dados.itens.filter((s) => s.data === data && s.setor === linha.setor);
    const posicao = Math.max(0, ...noDia.map((s) => s.posicao)) + 1;
    if (await salvar(linha, posicao, `OP ${ordem.numero} programada para ${dataCurtaBR(data)}.`)) {
      onFechar();
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && !ocupado && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Programar ordem</DialogTitle>
          <DialogDescription>
            O serviço entra na programação do dia com o líder, os ajudantes e o veículo da equipe.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm font-medium">
            Ordem de produção
            <select
              className={cn(selectClass, "mt-1")}
              value={ordemId}
              onChange={(e) => setOrdemId(e.target.value)}
            >
              <option value="">Escolha a ordem…</option>
              {dados.ordensAProgramar.map((o) => (
                <option key={o.id} value={o.id}>
                  OP {o.numero} · {o.clienteNome || o.descricao}
                  {o.dataPrevista ? ` · prazo ${dataCurtaBR(o.dataPrevista).slice(0, 5)}` : ""}
                </option>
              ))}
            </select>
          </label>
          {ordem && (
            <p className="rounded-lg bg-muted p-2 text-xs text-muted-foreground">
              {[ordem.servicoNome, ordem.descricao, ordem.localInstalacao]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              Dia
              <select
                className={cn(selectClass, "mt-1")}
                value={dias.includes(data) ? data : ""}
                onChange={(e) => e.target.value && setData(e.target.value)}
              >
                {!dias.includes(data) && <option value="">{dataCurtaBR(data)}</option>}
                {dias.map((d) => (
                  <option key={d} value={d} className="capitalize">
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
              onChange={(e) => setEquipeId(e.target.value)}
            >
              <option value="">Escolha a equipe…</option>
              {equipes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome} — {e.setor}
                </option>
              ))}
            </select>
          </label>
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
          {!dados.ordensAProgramar.length && (
            <p className="text-xs text-muted-foreground">
              Nenhuma ordem esperando programação. Para um serviço sem ordem, use a{" "}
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
            disabled={!ordem || !equipe || Boolean(horarioInvalido) || ocupado}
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
