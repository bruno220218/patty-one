import { useCallback, useEffect } from "react";
import { keepPreviousData, queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  checklistRepository,
  fetchCurrentUser,
  liberacaoOpcoesRepository,
  orcamentosParaLiberacao,
  lixeiraRepository,
  anexosRepository,
  briefingRepository,
  visitaRepository,
  paineisRepository,
  ciRepository,
  cadastroRepository,
  type CadastroFiltros,
  operacaoRepository,
  setoresRepository,
  type OrdemFiltros,
  comercialRepository,
  prazoRepository,
  statusServicosRepository,
  financeiroRepository,
  financeiroPagarRepository,
  dashboardRepository,
  midiaRepository,
  type VendaFiltros,
  type HistoricoFiltros,
  pessoasDaFuncao,
  type AnexoEntidade,
  emailDestinatariosRepository,
  liberacaoRepository,
  resolverListas,
  notificationRepository,
  projectRepository,
  teamRepository,
  estoqueRepository,
  comprasRepository,
  hojeISO,
  fluxoOrcamentoRepository,
  orcamentosPERepository,
  orcamentoRepository,
} from "@/lib/data";

// Queries run client-side only: the signed-in session lives in the browser.
export const checklistsQuery = () =>
  queryOptions({ queryKey: ["checklists"], queryFn: () => checklistRepository.list() });

export const checklistQuery = (id: string) =>
  queryOptions({ queryKey: ["checklists", id], queryFn: () => checklistRepository.get(id) });

export const projectsQuery = (archived: boolean) =>
  queryOptions({
    queryKey: ["projects", { archived }],
    queryFn: () => projectRepository.list({ archived }),
  });

export const projectQuery = (id: string) =>
  queryOptions({ queryKey: ["projects", id], queryFn: () => projectRepository.get(id) });

export const liberacoesQuery = () =>
  queryOptions({ queryKey: ["liberacoes"], queryFn: () => liberacaoRepository.list() });

export const liberacaoQuery = (id: string) =>
  queryOptions({ queryKey: ["liberacoes", id], queryFn: () => liberacaoRepository.get(id) });

export const useLiberacoes = () => useQuery(liberacoesQuery());
export const useLiberacao = (id: string) => useQuery(liberacaoQuery(id));

/** Option lists for the liberação form: editable table, or the built-in lists as fallback. */
export const useListasLiberacao = () => {
  const query = useQuery({
    queryKey: ["liberacao-opcoes"],
    queryFn: () => liberacaoOpcoesRepository.list(),
    staleTime: 5 * 60_000,
  });
  return { ...query, listas: resolverListas(query.data) };
};

/** Orçamentos fechados to link in a liberação de projetos, plus the one already linked (0057). */
export const useOrcamentosParaLiberacao = (incluir: string | null, enabled = true) =>
  useQuery({
    queryKey: ["liberacoes", "orcamentos", incluir],
    queryFn: () => orcamentosParaLiberacao(incluir),
    enabled,
  });

export const useTodosEventosLiberacao = () =>
  useQuery({
    queryKey: ["liberacoes", "eventos"],
    queryFn: () => liberacaoRepository.todosEventos(),
  });

export const useLiberacaoEventos = (id: string) =>
  useQuery({
    queryKey: ["liberacoes", id, "eventos"],
    queryFn: () => liberacaoRepository.eventos(id),
  });

export const useLixeira = () =>
  useQuery({ queryKey: ["lixeira"], queryFn: () => lixeiraRepository.list() });

export const useEmailDestinatarios = (enabled = true) =>
  useQuery({
    queryKey: ["email-destinatarios"],
    queryFn: () => emailDestinatariosRepository.list(),
    enabled,
  });

export const useAnexos = (entidade: AnexoEntidade, entidadeId: string) =>
  useQuery({
    queryKey: ["anexos", entidade, entidadeId],
    queryFn: () => anexosRepository.list(entidade, entidadeId),
  });

export const useBriefings = () =>
  useQuery({ queryKey: ["briefings"], queryFn: () => briefingRepository.list() });
export const useBriefing = (id: string) =>
  useQuery({ queryKey: ["briefings", id], queryFn: () => briefingRepository.get(id) });

export const useVisitas = () =>
  useQuery({ queryKey: ["visitas"], queryFn: () => visitaRepository.list() });
export const useVisita = (id: string) =>
  useQuery({ queryKey: ["visitas", id], queryFn: () => visitaRepository.get(id) });

/** Names of the people with any of these functions (for "responsável" pickers). */
export const usePessoasDaFuncao = (funcoes: string[], enabled = true) =>
  useQuery({
    queryKey: ["pessoas-da-funcao", ...funcoes],
    queryFn: () => pessoasDaFuncao(funcoes),
    staleTime: 5 * 60_000,
    enabled,
  });

export const useChecklists = () => useQuery(checklistsQuery());
export const useChecklist = (id: string) => useQuery(checklistQuery(id));
export const useProjects = (archived: boolean) => useQuery(projectsQuery(archived));
export const useProject = (id: string) => useQuery(projectQuery(id));

/** Runs a data operation, refreshes cached data and reports errors as toasts. */
export function useDataAction() {
  const queryClient = useQueryClient();
  return useCallback(
    async <T>(fn: () => Promise<T>, successMessage?: string): Promise<T | undefined> => {
      try {
        const result = await fn();
        await queryClient.invalidateQueries();
        if (successMessage) toast.success(successMessage);
        return result;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Algo deu errado. Tente novamente.");
        return undefined;
      }
    },
    [queryClient],
  );
}

export const currentUserQuery = () =>
  queryOptions({ queryKey: ["me"], queryFn: () => fetchCurrentUser(), staleTime: 60_000 });

export const teamQuery = () =>
  queryOptions({ queryKey: ["team"], queryFn: () => teamRepository.list() });

export const useCurrentUser = () => useQuery(currentUserQuery());
/** Dashboard numbers; refreshed every 5 minutes while the page is open. */
export const useDashboard = () =>
  useQuery({
    queryKey: ["dashboard"],
    queryFn: () => dashboardRepository.resumo(),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });
/** Production sectors in list order (null before migration 0031). */
export const useSetores = () =>
  useQuery({ queryKey: ["setores"], queryFn: () => setoresRepository.list(), staleTime: 60_000 });
export const useTeam = () => useQuery(teamQuery());

export const notificationsQuery = () =>
  queryOptions({ queryKey: ["notifications"], queryFn: () => notificationRepository.list() });

/** The signed-in person's notifications, kept live via Realtime (with polling as a fallback). */
export function useNotifications(userId: string | undefined, enabled: boolean) {
  const queryClient = useQueryClient();
  const active = Boolean(userId) && enabled;

  useEffect(() => {
    if (!active || !userId) return;
    return notificationRepository.subscribe(userId, () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    });
  }, [active, userId, queryClient]);

  return useQuery({ ...notificationsQuery(), enabled: active, refetchInterval: 60_000 });
}

export const usePaineis = () =>
  useQuery({ queryKey: ["paineis"], queryFn: () => paineisRepository.snapshot() });

export const usePainelHistorico = (painelId: string | null) =>
  useQuery({
    queryKey: ["paineis", "historico", painelId],
    queryFn: () => paineisRepository.historico(painelId as string),
    enabled: Boolean(painelId),
  });

export const useCis = () => useQuery({ queryKey: ["cis"], queryFn: () => ciRepository.list() });
export const useCi = (id: string) =>
  useQuery({ queryKey: ["cis", id], queryFn: () => ciRepository.get(id) });

// ---------- Cadastros ----------
export const cadastrosQuery = (filtros: CadastroFiltros, pagina: number) =>
  queryOptions({
    queryKey: ["cadastros", "lista", filtros, pagina],
    queryFn: () => cadastroRepository.list(filtros, pagina),
    placeholderData: keepPreviousData,
  });

export const useCadastros = (filtros: CadastroFiltros, pagina: number) =>
  useQuery(cadastrosQuery(filtros, pagina));

/** The person's id is in the key so bank details never carry over to another account. */
export const useCadastro = (id: string, comBancario: boolean, userId: string | undefined) =>
  useQuery({
    queryKey: ["cadastros", "ficha", id, comBancario, userId],
    queryFn: () => cadastroRepository.get(id, comBancario),
    enabled: Boolean(userId),
  });

// ---------- Operação (setor Produção) ----------
export const useRecursosOperacao = () =>
  useQuery({ queryKey: ["operacao", "recursos"], queryFn: () => operacaoRepository.recursos() });

export const useOrdens = (filtros: OrdemFiltros) =>
  useQuery({
    queryKey: ["operacao", "ordens", filtros],
    queryFn: () => operacaoRepository.ordens(filtros),
    placeholderData: keepPreviousData,
  });

export const useOrdem = (id: string) =>
  useQuery({
    queryKey: ["operacao", "ordem", id],
    queryFn: () => operacaoRepository.ordem(id),
    enabled: Boolean(id),
  });

export const useOrdensDaLiberacao = (liberacaoId: string) =>
  useQuery({
    queryKey: ["operacao", "liberacao", liberacaoId],
    queryFn: () => operacaoRepository.ordensDaLiberacao(liberacaoId),
    enabled: Boolean(liberacaoId),
  });

export const usePlanejamento = (inicio: string, fim: string) =>
  useQuery({
    queryKey: ["operacao", "planejamento", inicio, fim],
    queryFn: () => operacaoRepository.planejamento(inicio, fim),
    placeholderData: keepPreviousData,
  });

export const useProgramacao = (data: string) =>
  useQuery({
    queryKey: ["operacao", "programacao", data],
    queryFn: () => operacaoRepository.programacao(data),
  });

export const useProgramacaoSemana = (inicio: string, fim: string) =>
  useQuery({
    queryKey: ["operacao", "programacao-semana", inicio, fim],
    queryFn: () => operacaoRepository.programacaoSemana(inicio, fim),
    placeholderData: keepPreviousData,
  });

// ---------- Comercial ----------
export const useEmpresas = () =>
  useQuery({
    queryKey: ["comercial", "empresas"],
    queryFn: () => comercialRepository.empresas(),
    staleTime: 5 * 60_000,
  });

export const useVendas = (filtros: VendaFiltros, pagina: number) =>
  useQuery({
    queryKey: ["comercial", "vendas", filtros, pagina],
    queryFn: () => comercialRepository.list(filtros, pagina),
    placeholderData: keepPreviousData,
  });

export const useVenda = (id: string) =>
  useQuery({
    queryKey: ["comercial", "venda", id],
    queryFn: () => comercialRepository.get(id),
    enabled: Boolean(id),
  });

/** "Solicitar prazo" history of a pedido (0033). */
export const usePrazosDoPedido = (vendaId: string) =>
  useQuery({
    queryKey: ["comercial", "prazos", vendaId],
    queryFn: () => prazoRepository.doPedido(vendaId),
    enabled: Boolean(vendaId),
  });

/** Requests waiting for the PCP. */
/** Status Serviços (etapa 8): orders as Comercial follows them. */
export const useStatusServicos = () =>
  useQuery({
    queryKey: ["operacao", "status-servicos"],
    queryFn: () => statusServicosRepository.ordens(),
  });

export const usePrazosAbertos = () =>
  useQuery({
    queryKey: ["comercial", "prazos-abertos"],
    queryFn: () => prazoRepository.abertos(),
  });

export const usePedidosAbertos = (enabled = true) =>
  useQuery({
    queryKey: ["comercial", "pedidos-abertos"],
    queryFn: () => comercialRepository.pedidosAbertos(),
    enabled,
  });

export const useHistoricoComercial = (filtros: HistoricoFiltros, pagina: number) =>
  useQuery({
    queryKey: ["comercial", "historico", filtros, pagina],
    queryFn: () => comercialRepository.historico(filtros, pagina),
    placeholderData: keepPreviousData,
  });

// ---------- Mídia OOH ----------
export const useTiposMidia = () =>
  useQuery({
    queryKey: ["midia", "tipos"],
    queryFn: () => midiaRepository.tipos(),
    staleTime: 5 * 60_000,
  });

export const usePontosMidia = () =>
  useQuery({ queryKey: ["midia", "pontos"], queryFn: () => midiaRepository.pontos() });

export const usePontoMidia = (id: string) =>
  useQuery({
    queryKey: ["midia", "ponto", id],
    queryFn: () => midiaRepository.ponto(id),
    enabled: Boolean(id),
  });

/** The official calendar changes rarely. */
export const useCalendarioBissemanas = () =>
  useQuery({
    queryKey: ["midia", "calendario"],
    queryFn: () => midiaRepository.calendario(),
    staleTime: 60 * 60_000,
  });

export const useOcupacao = (ano: number, pontoId?: string) =>
  useQuery({
    queryKey: ["midia", "ocupacao", ano, pontoId ?? "todos"],
    queryFn: () => midiaRepository.ocupacao(ano, pontoId),
    placeholderData: keepPreviousData,
  });

// ---------- Financeiro (only Gestão, Direção and Financeiro can read) ----------
export const useContasReceber = (enabled = true) =>
  useQuery({
    queryKey: ["financeiro", "contas"],
    queryFn: () => financeiroRepository.contas(),
    enabled,
  });

export const useContratosAluguel = (enabled = true) =>
  useQuery({
    queryKey: ["financeiro", "aluguel"],
    queryFn: () => financeiroRepository.alugueis(),
    enabled,
  });

export const useContratosEnergia = (enabled = true) =>
  useQuery({
    queryKey: ["financeiro", "energia"],
    queryFn: () => financeiroRepository.energia(),
    enabled,
  });

export const useContasPagar = (enabled = true) =>
  useQuery({
    queryKey: ["financeiro", "pagar"],
    queryFn: () => financeiroPagarRepository.contas(),
    enabled,
  });

export const usePercentuaisVendedores = (enabled = true) =>
  useQuery({
    queryKey: ["financeiro", "percentuais"],
    queryFn: async () => ({
      percentuais: await financeiroPagarRepository.percentuais(),
      vendedores: await financeiroPagarRepository.vendedoresDosPedidos(),
    }),
    enabled,
  });

// ---------- Estoque (0046; everyone approved reads, costs only for whoever may see them) ----------
/** Null data = the estoque schema isn't available yet. */
export const useProdutosEstoque = () =>
  useQuery({ queryKey: ["estoque", "produtos"], queryFn: () => estoqueRepository.produtos() });

export const useSimilaresEstoque = (produtoId: string) =>
  useQuery({
    queryKey: ["estoque", "similares", produtoId],
    queryFn: () => estoqueRepository.similares(produtoId),
  });

export const useMovimentosEstoque = (produtoId?: string, enabled = true) =>
  useQuery({
    queryKey: ["estoque", "movimentos", produtoId ?? "todos"],
    queryFn: () => estoqueRepository.movimentos(produtoId),
    enabled,
  });

/** Logged product changes (0053): one product, or the latest of all. */
export const useAlteracoesEstoque = (produtoId?: string) =>
  useQuery({
    queryKey: ["estoque", "alteracoes", produtoId ?? "todos"],
    queryFn: () => estoqueRepository.alteracoes(produtoId),
  });

// ---------- Lista de material e previsão (0048) ----------
/** Null data = migration 0048 isn't applied yet. */
export const useMateriaisDaVenda = (vendaId: string) =>
  useQuery({
    queryKey: ["estoque", "materiais", "venda", vendaId],
    queryFn: () => estoqueRepository.materiaisDaVenda(vendaId),
    enabled: !!vendaId,
  });

export const useMateriaisDaOrdem = (ordemId: string) =>
  useQuery({
    queryKey: ["estoque", "materiais", "ordem", ordemId],
    queryFn: () => estoqueRepository.materiaisDaOrdem(ordemId),
    enabled: !!ordemId,
  });

export const useDemandaEstoque = (produtoId?: string, enabled = true) =>
  useQuery({
    queryKey: ["estoque", "demanda", produtoId ?? "todos"],
    queryFn: () => estoqueRepository.demanda(produtoId),
    enabled,
  });

/** Null data = migration 0048 isn't applied yet. */
export const usePrevisaoEstoque = (enabled = true) =>
  useQuery({
    queryKey: ["estoque", "previsao"],
    queryFn: () => estoqueRepository.previsao(),
    enabled,
  });

/** Per open ordem, the materials the stock doesn't cover (balance split by due date). */
export const useFaltasMaterial = (enabled = true) =>
  useQuery({
    queryKey: ["estoque", "faltas-por-ordem"],
    queryFn: () => estoqueRepository.faltasPorOrdem(),
    enabled,
  });

// ---------- Composição do orçamento (0050) ----------
export const useOrcamentoConfig = () =>
  useQuery({ queryKey: ["orcamento", "config"], queryFn: () => orcamentoRepository.config() });

/** Null data = migration 0050 isn't applied yet. */
export const useCustosOrcamento = (enabled = true) =>
  useQuery({
    queryKey: ["orcamento", "custos"],
    queryFn: () => orcamentoRepository.custos(),
    enabled,
  });

export const useCustosDaVenda = (vendaId: string, enabled = true) =>
  useQuery({
    queryKey: ["orcamento", "custos-venda", vendaId],
    queryFn: () => orcamentoRepository.custosDaVenda(vendaId),
    enabled: enabled && !!vendaId,
  });

export const useRevisoesOrcamento = (vendaId: string, enabled = true) =>
  useQuery({
    queryKey: ["orcamento", "revisoes", vendaId],
    queryFn: () => fluxoOrcamentoRepository.revisoes(vendaId),
    enabled: enabled && !!vendaId,
  });

// ---------- Orçamentos de Projetos Especiais (0052) ----------
/** Null data = migration 0052 isn't applied yet. */
export const useOrcamentosPE = () =>
  useQuery({ queryKey: ["orcamentos-pe", "lista"], queryFn: () => orcamentosPERepository.lista() });

export const useOrcamentoPE = (id: string) =>
  useQuery({
    queryKey: ["orcamentos-pe", "um", id],
    queryFn: () => orcamentosPERepository.um(id),
    enabled: !!id,
  });

export const useRevisoesOrcamentoPE = (id: string) =>
  useQuery({
    queryKey: ["orcamentos-pe", "revisoes", id],
    queryFn: () => orcamentosPERepository.revisoes(id),
    enabled: !!id,
  });

export const useOrcamentoDoBriefing = (briefingId: string) =>
  useQuery({
    queryKey: ["orcamentos-pe", "briefing", briefingId],
    queryFn: () => orcamentosPERepository.porBriefing(briefingId),
    enabled: !!briefingId,
  });

// ---------- Compras (0059) ----------
/** Null data = migration 0059 isn't applied yet. */
export const useSolicitacoesCompra = (enabled = true) =>
  useQuery({
    queryKey: ["compras", "solicitacoes"],
    queryFn: () => comprasRepository.solicitacoes(),
    enabled,
  });

export const usePedidosCompra = (enabled = true) =>
  useQuery({
    queryKey: ["compras", "pedidos"],
    queryFn: () => comprasRepository.pedidos(),
    enabled,
  });

export const usePedidoCompra = (id: string) =>
  useQuery({
    queryKey: ["compras", "pedido", id],
    queryFn: () => comprasRepository.pedido(id),
    enabled: !!id,
  });

export const useCotacoesCompra = (enabled = true) =>
  useQuery({
    queryKey: ["compras", "cotacoes"],
    queryFn: () => comprasRepository.cotacoes(),
    enabled,
  });

export const usePrazosFornecedor = (enabled = true) =>
  useQuery({
    queryKey: ["compras", "prazos"],
    queryFn: () => comprasRepository.prazos(),
    enabled,
  });

export const useSugestoesCompra = (enabled = true) =>
  useQuery({
    queryKey: ["compras", "sugestoes"],
    queryFn: () => comprasRepository.sugestoes(hojeISO()),
    enabled,
  });
