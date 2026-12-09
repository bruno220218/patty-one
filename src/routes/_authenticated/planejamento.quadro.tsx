import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Columns3,
  GripVertical,
  LayoutGrid,
  ListChecks,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Send,
  Trash2,
  TriangleAlert,
  Truck,
  UserCheck,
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
import { useSalvarServicoVerificado } from "@/components/app/servico-verificado";
import { EnviarEquipesDialog } from "@/components/app/enviar-equipes-dialog";
import { LiberacoesFeitasDialog } from "@/components/app/liberacoes-feitas-dialog";
import { ResumoDia } from "@/components/app/programacao-paineis";
import { ProgramacaoFiltrosBar } from "@/components/app/programacao-filtros-bar";
import { ServicoDialog as ServicoFormulario } from "@/components/app/servico-dialog";
import { AssistentePcp } from "@/components/app/assistente-pcp";
import { assinatura } from "@/lib/ai/assistente-pcp-client";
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
  linhaDaOrdem,
  linhaDoServico,
  linhaVazia,
  linhasDoPeriodo,
  montarQuadro,
  nomesCurtos,
  pessoalDoDia,
  nomesDosSetores,
  operacaoRepository,
  prazoDaOrdem,
  rotuloDiaQuadro,
  rotuloVeiculo,
  STATUS_PROGRAMACAO,
  validarPeriodo,
  equipesDoTipo,
  filtrarItensAProgramar,
  filtrarServicosProgramacao,
  PRAZO_FILTROS,
  type FiltrosProgramacao,
  type PrazoFiltro,
  type StatusProgramacao,
  type TipoProgramacao,
  type Equipe,
  type LiberacaoAProgramar,
  type LinhaProgramacao,
  type OrdemResumo,
  type ProgramacaoSemana,
  type Recursos,
  type ServicoProgramado,
  type ItemAProgramar,
  type AvisoProgramacao,
  type Colaborador,
} from "@/lib/data";
import { cn } from "@/lib/utils";

type Modo = "equipes" | "pipeline" | "resumo";
type Busca = {
  data: string;
  setor: string;
  modo: Modo;
  /** Filtros (como os de Projetos); vazios não aparecem na URL. */
  q?: string | undefined;
  prazo?: PrazoFiltro | undefined;
  situacao?: string | undefined;
  tipo?: TipoProgramacao | undefined;
};

const texto = (v: unknown) => (typeof v === "string" && v !== "" ? v : undefined);

export const Route = createFileRoute("/_authenticated/planejamento/quadro")({
  validateSearch: (s: Record<string, unknown>): Busca => ({
    data:
      typeof s["data"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s["data"])
        ? s["data"]
        : hojeISO(),
    setor: typeof s["setor"] === "string" ? s["setor"] : "",
    modo: s["modo"] === "pipeline" || s["modo"] === "resumo" ? s["modo"] : "equipes",
    q: texto(s["q"]),
    prazo:
      PRAZO_FILTROS.includes(s["prazo"] as PrazoFiltro) && s["prazo"] !== "todos"
        ? (s["prazo"] as PrazoFiltro)
        : undefined,
    situacao: STATUS_PROGRAMACAO.includes(s["situacao"] as StatusProgramacao)
      ? (s["situacao"] as string)
      : undefined,
    tipo: s["tipo"] === "interna" || s["tipo"] === "externa" ? s["tipo"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Programação de serviços — Patty One" },
      { name: "robots", content: "noindex" },
    ],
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
  /** Day whose "who is on a service / who is free" list is open. */
  const [pessoalDia, setPessoalDia] = useState<string | null>(null);
  /** "Feitas": liberações already done, to bring back to the production line. */
  const [feitas, setFeitas] = useState(false);
  /** A done liberação being programmed again (it isn't in "A programar"). */
  const [extra, setExtra] = useState<Item | null>(null);
  /** Full service form: a new service or "Editar" from the service dialog. */
  const [editar, setEditar] = useState<LinhaProgramacao | null>(null);
  const { salvar, dialogo } = useSalvarServicoVerificado(dados?.recursos ?? RECURSOS_VAZIOS);
  const podeGerir = canGerirOperacao(me);
  const hoje = hojeISO();
  const irPara = (data: string) => void navegar({ search: (a) => ({ ...a, data }) });

  const dias = useMemo(() => diasDoQuadro(inicio, dados?.itens), [inicio, dados]);
  const diaPadrao = search.modo === "resumo" ? search.data : dias.includes(hoje) ? hoje : inicio;
  const verResumo = (d: string) =>
    void navegar({ search: (a) => ({ ...a, modo: "resumo" as const, data: d }) });
  const filtros: FiltrosProgramacao = {
    busca: search.q ?? "",
    prazo: search.prazo ?? "todos",
    situacao: search.situacao ?? "",
    tipo: search.tipo ?? "todas",
  };
  const mudarFiltros = (f: FiltrosProgramacao) =>
    void navegar({
      replace: true,
      search: (a) => ({
        ...a,
        q: f.busca || undefined,
        prazo: f.prazo === "todos" ? undefined : f.prazo,
        situacao: f.situacao || undefined,
        tipo: f.tipo === "todas" ? undefined : f.tipo,
      }),
    });
  const itens = useMemo(
    () => (dados ? itensAProgramar(dados.ordensAProgramar, dados.liberacoesAProgramar) : []),
    [dados],
  );
  // O que aparece na tela com os filtros; salvar e arrastar continuam usando a lista completa.
  const visiveis = useMemo(() => {
    if (!dados) return null;
    const f = {
      busca: search.q ?? "",
      prazo: search.prazo ?? "todos",
      situacao: search.situacao ?? "",
      tipo: search.tipo ?? "todas",
    } satisfies FiltrosProgramacao;
    const servicos = (l: ServicoProgramado[]) =>
      filtrarServicosProgramacao(l, f, dados.prazos, hoje);
    return {
      dados: { ...dados, itens: servicos(dados.itens) },
      semBaixa: servicos(dados.semBaixa),
      pendencias: servicos(dados.pendencias),
      itens: filtrarItensAProgramar(itens, f, hoje),
      equipes: equipesDoTipo(dados.recursos.equipes, f.tipo),
    };
  }, [dados, itens, hoje, search.q, search.prazo, search.situacao, search.tipo]);
  const linhas = useMemo(
    () =>
      visiveis
        ? montarQuadro(visiveis.dados.itens, visiveis.equipes, dias, search.setor, podeGerir)
        : [],
    [visiveis, dias, search.setor, podeGerir],
  );
  const servicoAberto =
    aberto &&
    (dados?.itens.find((s) => s.id === aberto.id) ??
      dados?.semBaixa.find((s) => s.id === aberto.id) ??
      dados?.pendencias.find((s) => s.id === aberto.id));
  const avisos = useMemo(
    () =>
      visiveis
        ? avisosDaProgramacao(
            {
              itens: visiveis.dados.itens,
              semBaixa: visiveis.semBaixa,
              pendencias: visiveis.pendencias,
              aProgramar: visiveis.itens,
              prazos: visiveis.dados.prazos,
            },
            hoje,
          )
        : [],
    [visiveis, hoje],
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
      // Dropped on the "Sem equipe" row: leaves the team, keeps the people and vehicle.
      const tiraEquipe = alvo.equipeId === "" && Boolean(s.equipeId);
      if (s.data === alvo.data && !trocaEquipe && !tiraEquipe) return;
      const base = {
        ...linhaDoServico(s),
        data: alvo.data,
        ...(tiraEquipe ? { equipeId: "" } : {}),
      };
      const linha = trocaEquipe && equipeAlvo ? linhaComEquipe(base, equipeAlvo) : base;
      void salvar(
        linha,
        s.posicao,
        `Movido para ${dataCurtaBR(alvo.data)}${trocaEquipe ? ` (${equipeAlvo?.nome})` : tiraEquipe ? " (Sem equipe)" : ""}.`,
      );
      return;
    }
    const item = itens.find((i) => i.chave === dado.chave);
    if (!item) return;
    if (equipeAlvo) void programarDireto(item, alvo.data, equipeAlvo);
    else
      setProgramar({
        chave: item.chave,
        data: alvo.data,
        // "Sem equipe" row: pick the people one by one.
        equipeId: alvo.equipeId === "" ? AVULSA : ultimaEquipe,
      });
  }

  return (
    <>
      <PageHeader
        title="Programação de serviços"
        description="Arraste para programar: segure o cartão (no celular, mantenha o dedo um instante) e solte no dia ou na equipe. Toque num serviço para mudar a situação, editar ou reagendar."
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
            {podeGerir && dados && (
              <Button variant="outline" onClick={() => setEditar(linhaVazia(diaPadrao))}>
                <Plus />
                Novo serviço
              </Button>
            )}
            {podeGerir && dados && (
              <Button variant="outline" onClick={() => setFeitas(true)}>
                <CheckCheck />
                Feitas
              </Button>
            )}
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
                  ["resumo", "Resumo do dia", ListChecks],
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

        {dados && (
          <ProgramacaoFiltrosBar
            filtros={filtros}
            onChange={mudarFiltros}
            mostrados={
              visiveis?.dados.itens.filter(
                (s) => dias.includes(s.data) && (!search.setor || s.setor === search.setor),
              ).length ?? 0
            }
            total={
              dados.itens.filter(
                (s) => dias.includes(s.data) && (!search.setor || s.setor === search.setor),
              ).length
            }
          />
        )}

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
                dados={visiveis?.dados ?? dados}
                dias={dias}
                setor={search.setor}
                hoje={hoje}
                itens={visiveis?.itens ?? itens}
                podeGerir={podeGerir}
                onAbrir={setAberto}
                onDia={verResumo}
                onPessoal={setPessoalDia}
                onProgramar={(item) =>
                  setProgramar({
                    chave: item.chave,
                    data: dias.includes(hoje) ? hoje : inicio,
                    equipeId: ultimaEquipe,
                  })
                }
              />
            ) : search.modo === "resumo" ? (
              <ResumoDaSemana
                dias={dias}
                dia={dias.includes(search.data) ? search.data : (dias[0] ?? inicio)}
                hoje={hoje}
                itens={(visiveis?.dados.itens ?? dados.itens).filter(
                  (s) => !search.setor || s.setor === search.setor,
                )}
                podeMudarStatus={canExecutarOperacao(me)}
                assistente={podeGerir}
                onDia={verResumo}
              />
            ) : (
              <div className="space-y-5">
                {podeGerir && (
                  <AProgramarPainel
                    itens={visiveis?.itens ?? itens}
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
                              <button
                                type="button"
                                title="Ver o resumo do dia"
                                onClick={() => verResumo(d)}
                                className="capitalize hover:underline"
                              >
                                {rotuloDiaQuadro(d)}
                              </button>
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
                                  {podeGerir && d >= hoje && (
                                    <button
                                      type="button"
                                      aria-label={`Programar para ${l.titulo} em ${rotuloDiaQuadro(d)}`}
                                      onClick={() =>
                                        setProgramar({
                                          chave: "",
                                          data: d,
                                          equipeId: l.equipeId || AVULSA,
                                        })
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
                      <tfoot>
                        <tr className="border-t bg-muted/40 align-top">
                          <th className="sticky left-0 z-10 bg-muted p-2 text-left text-xs font-medium">
                            Pessoal livre
                          </th>
                          {dias.map((d) => (
                            <td key={d} className="border-l p-1.5">
                              <BotaoPessoal
                                pessoal={pessoalDoDia(dados.itens, dados.recursos.colaboradores, d)}
                                onAbrir={() => setPessoalDia(d)}
                              />
                            </td>
                          ))}
                        </tr>
                      </tfoot>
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
            onEditar={() => {
              setEditar(linhaDoServico(servicoAberto));
              setAberto(null);
            }}
            onFechar={() => setAberto(null)}
          />
        )}
        {dados && programar && (
          <ProgramarDialog
            inicial={programar}
            dados={dados}
            itens={extra ? [extra, ...itens.filter((i) => i.chave !== extra.chave)] : itens}
            dias={dias}
            onProgramado={setUltimaEquipe}
            onNovo={(d) => {
              setProgramar(null);
              setEditar(linhaVazia(d));
            }}
            onFechar={() => {
              setProgramar(null);
              setExtra(null);
            }}
          />
        )}
        {feitas && (
          <LiberacoesFeitasDialog
            onFechar={() => setFeitas(false)}
            onProgramar={(lib) => {
              const item = itensAProgramar([], [lib])[0]!;
              setFeitas(false);
              setExtra(item);
              setProgramar({ chave: item.chave, data: diaPadrao, equipeId: ultimaEquipe });
            }}
          />
        )}
        {dados && editar && (
          <ServicoFormulario
            key={editar.id || `novo-${editar.data}`}
            dados={dados}
            inicial={editar}
            onFechar={() => setEditar(null)}
          />
        )}
        {dados && pessoalDia && (
          <PessoalDoDiaDialog
            data={pessoalDia}
            pessoal={pessoalDoDia(dados.itens, dados.recursos.colaboradores, pessoalDia)}
            onFechar={() => setPessoalDia(null)}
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
        {s.liberacaoNumero ? ` · Lib. ${s.liberacaoNumero}` : ""}
      </span>
      {mostrarEquipe && (
        <span className="mt-0.5 block truncate text-[11px] font-medium text-foreground/70">
          {s.equipeNome || s.liderNome || "Sem equipe"}
        </span>
      )}
      <PessoasDoServico servico={s} />
    </button>
  );
}

/** Names of the people on a service, always visible on the card. */
function PessoasDoServico({ servico: s }: { servico: ServicoProgramado }) {
  const nomes = [s.liderNome, ...s.ajudantes.map((a) => a.nome)].filter(Boolean);
  return (
    <span
      className={cn(
        "mt-0.5 flex items-center gap-1 text-[11px]",
        nomes.length ? "text-foreground/80" : "font-medium text-amber-700 dark:text-amber-400",
      )}
    >
      <UsersRound className="size-3 shrink-0" />
      <span className="min-w-0 truncate" title={nomes.join(", ")}>
        {nomes.length ? nomesCurtos(nomes).join(", ") : "Sem pessoas"}
      </span>
    </span>
  );
}

type Pessoal = ReturnType<typeof pessoalDoDia<Colaborador>>;

/** Day cell: how many people are free, with their names; opens the full list. */
function BotaoPessoal({ pessoal, onAbrir }: { pessoal: Pessoal; onAbrir: () => void }) {
  const livres = pessoal.disponiveis.map((c) => c.nome);
  return (
    <button
      type="button"
      onClick={onAbrir}
      className={cn(
        "block w-full rounded-md border px-2 py-1 text-left text-[11px] leading-snug",
        livres.length
          ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          : "bg-card text-muted-foreground",
      )}
    >
      <span className="block font-semibold">
        {livres.length
          ? `${livres.length} livre${livres.length > 1 ? "s" : ""}`
          : "Todos escalados"}
        <span className="font-normal opacity-80">
          {" "}
          · {pessoal.escalados.length} escalado{pessoal.escalados.length === 1 ? "" : "s"}
        </span>
      </span>
      {livres.length > 0 && (
        <span className="line-clamp-2">
          {nomesCurtos(livres, [
            ...livres,
            ...pessoal.escalados.map((e) => e.colaborador.nome),
          ]).join(", ")}
        </span>
      )}
    </button>
  );
}

/** "livre" or "em Equipe X" next to a name when choosing people. */
function TagPessoa({ onde }: { onde: string[] | undefined }) {
  return onde ? (
    <span
      className="max-w-[55%] shrink-0 truncate rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-900 dark:bg-amber-950 dark:text-amber-200"
      title={onde.join(", ")}
    >
      em {onde.join(", ")}
    </span>
  ) : (
    <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 text-[10px] text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
      livre
    </span>
  );
}

function PessoalDoDiaDialog({
  data,
  pessoal,
  onFechar,
}: {
  data: string;
  pessoal: Pessoal;
  onFechar: () => void;
}) {
  return (
    <Dialog open onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="capitalize">Pessoal · {rotuloDiaQuadro(data)}</DialogTitle>
          <DialogDescription>
            Quem já está em algum serviço neste dia e quem ainda está livre para programar.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[65vh] space-y-4 overflow-y-auto text-sm">
          <section>
            <h3 className="mb-1.5 flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
              <UsersRound className="size-4" />
              Disponíveis ({pessoal.disponiveis.length})
            </h3>
            {pessoal.disponiveis.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {pessoal.disponiveis.map((c) => (
                  <li
                    key={c.id}
                    className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                  >
                    {c.nome}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">Todo o pessoal já está escalado.</p>
            )}
          </section>
          <section>
            <h3 className="mb-1.5 flex items-center gap-1.5 font-semibold">
              <UserCheck className="size-4" />
              Escalados ({pessoal.escalados.length})
            </h3>
            {pessoal.escalados.length ? (
              <ul className="divide-y rounded-lg border">
                {pessoal.escalados.map((e) => (
                  <li key={e.colaborador.id} className="flex gap-2 px-3 py-1.5">
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {e.colaborador.nome}
                    </span>
                    <span className="min-w-0 truncate text-right text-xs text-muted-foreground">
                      {e.onde.join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">Ninguém escalado neste dia.</p>
            )}
          </section>
          <p className="text-xs text-muted-foreground">
            Conta os funcionários ativos dos processos que entram na programação (Produtos, serviços
            e colaboradores). Serviços Não realizado não ocupam ninguém.
          </p>
        </div>
      </DialogContent>
    </Dialog>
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
  // "Já foi feita" asks once more (a slip of the finger concludes the liberação's project).
  const [confirmando, setConfirmando] = useState(false);
  const prazo = prazoDaOrdem(item.prazo, hoje);

  /** Out of the list right away, with "Desfazer" in the message. */
  async function jaFoiFeita(id: string) {
    setDispensando(true);
    const ok = await run(() => operacaoRepository.dispensarLiberacao(id).then(() => true));
    setDispensando(false);
    if (ok) {
      toast.success(
        `${item.rotulo} saiu da lista e o projeto dela foi concluído. Ela fica em "Feitas".`,
        {
          action: {
            label: "Desfazer",
            onClick: () =>
              void run(
                () => operacaoRepository.dispensarLiberacao(id, true),
                "Voltou para a lista.",
              ),
          },
        },
      );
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
        {confirmando && item.tipo === "liberacao" ? (
          <div className="space-y-1.5 rounded-md border border-amber-400/50 bg-amber-400/10 p-2 text-xs">
            <p>Confirma que já foi feita? Ela sai da lista e o projeto dela é concluído.</p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="ghost"
                className="h-8 flex-1 px-2 text-xs"
                onClick={() => setConfirmando(false)}
              >
                Não
              </Button>
              <Button
                size="sm"
                className="h-8 flex-1 px-2 text-xs"
                disabled={dispensando}
                onClick={() => void jaFoiFeita(item.liberacao.id)}
              >
                {dispensando ? <Loader2 className="animate-spin" /> : <CheckCheck />}
                Sim, já foi feita
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            {item.tipo === "liberacao" && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 flex-1 px-2 text-xs"
                onClick={() => setConfirmando(true)}
              >
                <CheckCheck />
                Já foi feita
              </Button>
            )}
            <Button size="sm" className="h-8 flex-1 px-3" onClick={onProgramar}>
              Programar
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** "Resumo do dia": one day of the week, by team, with the WhatsApp message for anyone. */
function ResumoDaSemana({
  dias,
  dia,
  hoje,
  itens,
  podeMudarStatus,
  assistente,
  onDia,
}: {
  dias: string[];
  dia: string;
  hoje: string;
  itens: ServicoProgramado[];
  podeMudarStatus: boolean;
  assistente: boolean;
  onDia: (d: string) => void;
}) {
  const doDia = useMemo(() => itens.filter((s) => s.data === dia), [itens, dia]);
  return (
    <div className="space-y-4">
      <div data-rolagem-x className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {dias.map((d) => {
          const qtd = itens.filter((s) => s.data === d).length;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={d === dia}
              onClick={() => onDia(d)}
              className={cn(
                "flex shrink-0 flex-col items-center rounded-lg border px-3 py-1.5 text-xs capitalize transition",
                d === dia
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground",
                d === hoje && d !== dia && "border-primary/50 text-primary",
              )}
            >
              <span className="font-medium">{d === hoje ? "Hoje" : rotuloDiaQuadro(d)}</span>
              <span>{qtd === 1 ? "1 serviço" : `${qtd} serviços`}</span>
            </button>
          );
        })}
      </div>
      {assistente && (
        <AssistentePcp
          pedido={{ momento: "programacao", data: dia }}
          versao={assinatura(doDia.map((i) => `${i.id}:${i.status}`).join(","))}
        />
      )}
      <ResumoDia itens={doDia} data={dia} podeMudarStatus={podeMudarStatus} />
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
  onDia,
  onPessoal,
}: {
  dados: ProgramacaoSemana;
  dias: string[];
  setor: string;
  hoje: string;
  itens: Item[];
  podeGerir: boolean;
  onAbrir: (s: ServicoProgramado) => void;
  onProgramar: (item: Item) => void;
  onDia: (d: string) => void;
  onPessoal: (d: string) => void;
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
              <button
                type="button"
                title="Ver o resumo do dia"
                onClick={() => onDia(d)}
                className="capitalize hover:underline"
              >
                {d === hoje ? "Hoje" : d === adicionarDias(hoje, 1) ? "Amanhã" : rotuloDiaQuadro(d)}
              </button>
              <Badge variant="secondary">{servicos.length}</Badge>
            </h3>
            <div className="border-b p-2">
              <BotaoPessoal
                pessoal={pessoalDoDia(dados.itens, dados.recursos.colaboradores, d)}
                onAbrir={() => onPessoal(d)}
              />
            </div>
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
  onEditar,
  onFechar,
}: {
  servico: ServicoProgramado;
  dados: ProgramacaoSemana;
  podeMover: boolean;
  podeMudarStatus: boolean;
  onEditar: () => void;
  onFechar: () => void;
}) {
  const run = useDataAction();
  const { ocupado, salvar, dialogo } = useSalvarServicoVerificado(dados.recursos);
  // Not done / waiting for a team: it needs a new date, so it suggests tomorrow and goes back to Programado.
  const pendente = s.status === "Não realizado" || s.status === "Aguardando equipe";
  const amanha = adicionarDias(hojeISO(), 1);
  const [data, setData] = useState(pendente && s.data < amanha ? amanha : s.data);
  const [excluindo, setExcluindo] = useState(false);
  const [equipe, setEquipe] = useState(s.equipeId ?? "");
  const [mudando, setMudando] = useState(false);
  const equipes = dados.recursos.equipes.filter((e) => e.ativo || e.id === s.equipeId);
  const mudou = data !== s.data || equipe !== (s.equipeId ?? "");

  async function mover() {
    const base = {
      ...linhaDoServico(s),
      data,
      ...(pendente ? { status: "Programado" as const } : {}),
    };
    const eq = equipes.find((e) => e.id === equipe);
    const linha = eq && eq.id !== s.equipeId ? linhaComEquipe(base, eq) : base;
    const msg = `${pendente ? "Reagendado" : "Movido"} para ${dataCurtaBR(data)}.`;
    if (await salvar(linha, s.posicao, msg)) onFechar();
  }

  async function excluir() {
    const ok = await run(
      () => operacaoRepository.salvarProgramacao([], [s.id]),
      "Serviço excluído.",
    );
    if (ok !== undefined) onFechar();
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
            {s.liberacaoNumero ? ` · Liberação nº ${s.liberacaoNumero}` : ""}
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
            <p className="text-sm font-medium sm:col-span-2">
              {pendente ? "Reagendar (volta para Programado)" : "Mover"}
            </p>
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

        {excluindo ? (
          <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
            <p>
              Excluir este serviço de {dataCurtaBR(s.data)}? Os links de imagens dele também saem.
              Os outros dias do mesmo serviço continuam.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setExcluindo(false)}>
                Voltar
              </Button>
              <Button variant="destructive" size="sm" onClick={() => void excluir()}>
                Excluir
              </Button>
            </div>
          </div>
        ) : (
          <DialogFooter className="flex-row flex-wrap gap-2 sm:justify-between">
            {podeMover && (
              <div className="flex gap-2">
                <Button variant="outline" onClick={onEditar}>
                  <Pencil />
                  Editar
                </Button>
                <Button
                  variant="ghost"
                  className="text-destructive"
                  aria-label="Excluir serviço"
                  onClick={() => setExcluindo(true)}
                >
                  <Trash2 />
                </Button>
              </div>
            )}
            {podeMover && (
              <Button className="ml-auto" disabled={!mudou || ocupado} onClick={() => void mover()}>
                {ocupado && <Loader2 className="animate-spin" />}
                {pendente ? "Reagendar" : "Mover"}
              </Button>
            )}
          </DialogFooter>
        )}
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
  onNovo,
  onFechar,
}: {
  inicial: Programar;
  dados: ProgramacaoSemana;
  itens: Item[];
  dias: string[];
  onProgramado: (equipeId: string) => void;
  /** Opens the full form for a service without order or liberação on that day. */
  onNovo: (data: string) => void;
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
  const [alterarPessoas, setAlterarPessoas] = useState(inicial.equipeId === AVULSA);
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
  // Only people of a processo that entra na programação (plus whoever is already chosen).
  const colaboradores = dados.recursos.colaboradores.filter(
    (c) =>
      c.ativo &&
      (c.naProgramacao !== false || c.id === pessoas.lider || pessoas.ajudantes.includes(c.id)),
  );
  const veiculos = dados.recursos.veiculos.filter((v) => v.ativo);
  const nomeColab = (id: string) => colaboradores.find((c) => c.id === id)?.nome ?? "";
  const item = itens.find((i) => i.chave === chave);
  const datas = variosDias ? datasDoPeriodo(data, ate, { sabado, domingo }) : [data];
  const erroPeriodo = variosDias ? validarPeriodo(data, ate, { sabado, domingo }) : null;
  // Who is already on a service on the chosen day(s): shown next to each name.
  const chaveDatas = datas.join();
  const emServico = (() => {
    const m = new Map<string, string[]>();
    for (const d of chaveDatas.split(",").slice(0, 31)) {
      for (const e of pessoalDoDia(dados.itens, dados.recursos.colaboradores, d).escalados) {
        const lista = m.get(e.colaborador.id) ?? [];
        for (const o of e.onde) {
          const rotulo = chaveDatas.includes(",") ? `${o} (${dataCurtaBR(d).slice(0, 5)})` : o;
          if (!lista.includes(rotulo)) lista.push(rotulo);
        }
        m.set(e.colaborador.id, lista);
      }
    }
    return m;
  })();
  const livres = colaboradores.filter((c) => !emServico.has(c.id) && c.naProgramacao !== false);
  const tagOcupado = (id: string) =>
    emServico.has(id) ? ` — em ${emServico.get(id)!.join(", ")}` : "";
  const selecionadosOcupados = [pessoas.lider, ...pessoas.ajudantes].filter(
    (id) => id && emServico.has(id),
  );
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
                    {[pessoas.lider, ...pessoas.ajudantes]
                      .filter((id) => id && nomeColab(id))
                      .map((id) => nomeColab(id) + (emServico.has(id) ? " ⚠" : ""))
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
                          {tagOcupado(c.id) || " — livre"}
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
                            <span className="min-w-0 flex-1 truncate">{c.nome}</span>
                            <TagPessoa onde={emServico.get(c.id)} />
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
          {selecionadosOcupados.length > 0 && (
            <p className="flex gap-1.5 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <TriangleAlert className="size-4 shrink-0" />
              <span>
                Já escalado neste dia:{" "}
                {selecionadosOcupados
                  .map((id) => `${nomeColab(id)} (${emServico.get(id)!.join(", ")})`)
                  .join("; ")}
                .
              </span>
            </p>
          )}
          <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            <span className="font-semibold">
              {livres.length
                ? `Livres ${datas.length > 1 ? "no período" : "neste dia"} (${livres.length}): `
                : `Todo o pessoal já está escalado ${datas.length > 1 ? "no período" : "neste dia"}.`}
            </span>
            {nomesCurtos(
              livres.map((c) => c.nome),
              colaboradores.map((c) => c.nome),
            ).join(", ")}
          </div>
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
              Nada esperando programação. Para um serviço sem ordem nem liberação, use{" "}
              <button type="button" onClick={() => onNovo(data)} className="text-primary underline">
                Novo serviço
              </button>
              .
            </p>
          )}
        </div>
        <DialogFooter className="flex-row flex-wrap gap-2">
          {itens.length > 0 && (
            <Button
              variant="ghost"
              className="mr-auto"
              disabled={ocupado}
              onClick={() => onNovo(data)}
            >
              <Plus />
              Serviço avulso
            </Button>
          )}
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
