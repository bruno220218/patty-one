/**
 * Data for the Orquestrador's sector agents that weren't connected yet: Compras/Estoque,
 * Orçamentos, Mapeamento and Criação. Each builder turns what Patty One already records into the
 * JSON the sector's skill reads, with `premissas` saying what is inferred or not recorded.
 * Pure functions (loading in cloud-skill-setores.ts), tested in skill-setores.test.ts.
 */
import { adicionarDias } from "./planejamento-rules";
import { PEDIDO_EM_ABERTO, type SugestaoCompra } from "./compras-rules";
import type { PedidoCompra } from "./cloud-compras";
import { diasEntre } from "./skill-comercial";
import { rotuloOrcamento, type SituacaoOrcamento } from "./orcamento-rules";
import type { MaterialItem, PrevisaoEstoque, ProdutoEstoque } from "./cloud-estoque";
import type { OrcamentoPEResumo } from "./cloud-orcamentos-pe";
import type { Briefing } from "./cloud-briefings";
import type { Ci } from "./cloud-cis";
import type { Painel, Vinheta } from "./cloud-paineis";
import type { PontoMidia } from "./cloud-midia";
import type { OcupacaoLinha, PeriodoOficial } from "./midia-rules";

/** Longest list sent per block, so the JSON stays small for the AI. */
export const MAX_LINHAS_SKILL = 150;
const corta = <T>(lista: T[]) => lista.slice(0, MAX_LINHAS_SKILL);
const resumo = (s: string, n = 300) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const arred = (n: number) => Math.round(n * 1000) / 1000;

// ---------- Compras e Estoque ----------
export interface DadosSkillCompras {
  hoje: string;
  produtos: ProdutoEstoque[];
  previsao: PrevisaoEstoque[];
  /** Material lists of approved, open services (estoque.v_demanda). */
  demanda: MaterialItem[];
  /** Compras (0059): what to buy and until when, and the open purchase orders. Absent before it. */
  sugestoes?: SugestaoCompra[] | null;
  pedidos?: PedidoCompra[] | null;
}

export function montarEntradaSkillCompras(d: DadosSkillCompras) {
  const ativos = d.produtos.filter((p) => p.ativo);
  const abaixo = ativos
    .filter(
      (p) => p.estoqueMinimo !== null && p.estoqueMinimo > 0 && p.quantidade < p.estoqueMinimo,
    )
    .map((p) => ({
      codigo: p.codigo,
      produto: p.nome,
      unidade: p.unidade,
      saldo: arred(p.quantidade),
      estoque_minimo: p.estoqueMinimo,
      repor_ate_minimo: arred((p.estoqueMinimo ?? 0) - p.quantidade),
      fornecedor: p.fornecedor,
      ultima_entrada: p.ultimaEntrada,
    }))
    .sort((a, b) => b.repor_ate_minimo - a.repor_ate_minimo);

  const comFalta = d.previsao.filter((p) => p.ativo && p.falta > 0);
  const idsFalta = new Set(comFalta.map((p) => p.id));
  const servicosPorProduto = new Map<string, MaterialItem[]>();
  for (const m of d.demanda) {
    if (!idsFalta.has(m.produtoId) || !m.contaNaPrevisao || m.pendente <= 0) continue;
    servicosPorProduto.set(m.produtoId, [...(servicosPorProduto.get(m.produtoId) ?? []), m]);
  }
  const faltas = comFalta
    .map((p) => ({
      codigo: p.codigo,
      produto: p.nome,
      unidade: p.unidade,
      saldo: arred(p.saldo),
      reservado_para_servicos: arred(p.reservado),
      falta: arred(p.falta),
      falta_com_minimo: arred(p.faltaComMinimo),
      fornecedor: p.fornecedor,
      servicos: (servicosPorProduto.get(p.id) ?? []).map((m) => ({
        os: m.ordemNumero,
        situacao_os: m.ordemStatus,
        pedido: m.vendaTipo === "pedido" ? m.vendaNumero : null,
        proposta_aprovada: m.vendaTipo === "proposta" ? m.vendaNumero : null,
        cliente: m.cliente,
        item: resumo(m.itemDescricao, 120),
        pendente: arred(m.pendente),
      })),
    }))
    .sort((a, b) => b.falta - a.falta);

  return {
    data_referencia: d.hoje,
    itens_abaixo_do_minimo: corta(abaixo),
    faltas_para_servicos: corta(faltas),
    ...(d.sugestoes
      ? {
          comprar: corta(
            d.sugestoes.map((s) => ({
              codigo: s.codigo,
              produto: s.nome,
              unidade: s.unidade,
              comprar: s.comprar,
              a_caminho: s.aCaminho,
              chega_em: s.chegaEm,
              ja_pedido_pela_equipe: s.solicitado,
              ordens: s.ordens.map((o) => ({
                os: o.numero,
                data_prevista: o.dataPrevista,
                falta: o.falta,
              })),
              precisa_em: s.precisaEm,
              fornecedor: s.fornecedor,
              lead_time_dias: s.prazoDias,
              lead_time_origem: s.prazoAprendido ? "media_dos_recebimentos" : "padrao_7_dias",
              compre_ate: s.compreAte,
              urgencia: s.urgencia.toUpperCase(),
            })),
          ),
        }
      : {}),
    ...(d.pedidos
      ? {
          pedidos_de_compra_abertos: corta(
            d.pedidos
              .filter((x) => PEDIDO_EM_ABERTO.includes(x.status))
              .map((x) => ({
                numero: x.numero,
                fornecedor: x.fornecedor,
                situacao: x.status,
                entrega_combinada: x.dataPrometida,
                atrasado:
                  !!x.dataPrometida &&
                  x.dataPrometida < d.hoje &&
                  (x.status === "Enviado" || x.status === "Recebido parcial"),
                itens: x.itens,
                itens_faltando_chegar: x.itensPendentes,
              })),
          ),
        }
      : {}),
    totais: {
      produtos_ativos: ativos.length,
      abaixo_do_minimo: abaixo.length,
      sem_estoque_minimo_definido: ativos.filter((p) => !p.estoqueMinimo).length,
      produtos_com_falta_para_servicos: faltas.length,
    },
    premissas: [
      "saldo = soma dos movimentos do estoque (entradas, baixas, devoluções, perdas e ajustes).",
      "faltas_para_servicos: o que as listas de material de pedidos abertos e propostas aprovadas ainda vão consumir (descontado o que já foi baixado) e o saldo não cobre.",
      ...(d.sugestoes
        ? [
            "comprar: falta das ordens (o saldo vai primeiro para quem entrega antes) e do estoque mínimo, menos o que já tem pedido de compra aprovado (a_caminho). compre_ate = data da ordem mais próxima − lead time do fornecedor (média dos recebimentos; sem histórico, 7 dias). Use esses números; não recalcule.",
            "Todo pedido de compra é aprovado pela Gestão/Direção antes de ir ao fornecedor; o recebimento é pela nota (XML) e cria a conta a pagar.",
          ]
        : [
            "Prazo de entrega do fornecedor (lead time) não é registrado: a data limite de compra não dá para calcular; diga isso em vez de supor.",
            "Pedidos de compra e recebimentos não são registrados no sistema: não há como saber se uma falta já foi comprada.",
          ]),
      "Itens sem estoque mínimo definido não entram em itens_abaixo_do_minimo.",
    ],
  };
}

/** Colagem liberação cut, days before the bi-week starts (decision of 04/12/2026). */
export const DIAS_CORTE_COLAGEM = 5;

// ---------- Orçamentos ----------
export interface DadosSkillOrcamentos {
  hoje: string;
  orcamentos: OrcamentoPEResumo[];
  briefings: Briefing[];
}

const NOME_SITUACAO: Record<SituacaoOrcamento, string> = {
  em_orcamento: "COM_PROJETOS",
  devolvido: "DEVOLVIDO_PELA_GESTAO",
  aguardando_aprovacao: "AGUARDANDO_GESTAO",
  aprovado: "FECHADO",
};

export function montarEntradaSkillOrcamentos(d: DadosSkillOrcamentos) {
  const linha = (o: OrcamentoPEResumo) => ({
    orcamento: `${rotuloOrcamento(o)}/${o.ano}`,
    cliente: o.cliente || null,
    informacoes: resumo(o.informacoes, 200) || null,
    situacao: NOME_SITUACAO[o.situacao],
    revisao: o.revisao,
    custo: Math.round(o.custo * 100) / 100,
    criado_em: o.createdAt.slice(0, 10),
    dias_desde_ultima_mudanca: Math.max(0, diasEntre(o.updatedAt, d.hoje)),
    tem_briefing: o.briefingId !== null,
    proposta_gerada: o.vendaId !== null,
  });
  const porAntiguidade = (a: OrcamentoPEResumo, b: OrcamentoPEResumo) =>
    a.updatedAt.localeCompare(b.updatedAt);
  const ativos = [...d.orcamentos].sort(porAntiguidade);
  const comOrcamento = new Set(d.orcamentos.map((o) => o.briefingId).filter(Boolean));
  const briefingsSemOrcamento = d.briefings
    .filter((b) => b.destino === "projetos_especiais" && b.status !== "concluido")
    .filter((b) => !comOrcamento.has(b.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((b) => ({
      briefing: b.numero,
      cliente: b.cliente,
      vendedor: b.vendedor || null,
      titulo: b.titulo,
      descricao: resumo(b.descricao) || null,
      formatos_e_medidas: resumo(b.formatos, 200) || null,
      prazo: b.prazo,
      dias_aberto: Math.max(0, diasEntre(b.createdAt, d.hoje)),
    }));

  return {
    data_referencia: d.hoje,
    fila_projetos: corta(
      ativos.filter((o) => o.situacao === "em_orcamento" || o.situacao === "devolvido").map(linha),
    ),
    aguardando_gestao: corta(
      ativos.filter((o) => o.situacao === "aguardando_aprovacao").map(linha),
    ),
    fechados_sem_proposta: corta(
      ativos.filter((o) => o.situacao === "aprovado" && !o.vendaId).map(linha),
    ),
    briefings_de_orcamento_sem_orcamento: corta(briefingsSemOrcamento),
    premissas: [
      "Orçamentos de Projetos Especiais (planilha por camadas): custo = soma das linhas; o preço sai do custo ÷ fatores da Gestão.",
      "Medidas não são campos próprios: ficam em texto no briefing (formatos_e_medidas/descricao) ou na visita técnica, que não vem aqui. Se não estiverem no texto, trate como medida faltando.",
      "Previsão de entrega da fila não é registrada: só a idade de cada orçamento (dias_desde_ultima_mudanca).",
      "Lista de materiais de cada orçamento não vem aqui (fica na planilha); a lista que conta no estoque nasce quando o Comercial gera a proposta.",
    ],
  };
}

// ---------- Mapeamento ----------
export interface OrdemColagemSkill {
  numero: number;
  status: string;
  dataPrevista: string | null;
  pontoId: string | null;
  bissemanaAno: number | null;
  bissemanaNumero: number | null;
  cliente: string | null;
}
export interface DadosSkillMapeamento {
  hoje: string;
  pontos: PontoMidia[];
  calendario: PeriodoOficial[];
  ocupacao: (OcupacaoLinha & { ano: number })[];
  ordensColagem: OrdemColagemSkill[];
}

/** How many bi-weeks ahead (from the current one) go to the agent. */
export const BISSEMANAS_SKILL = 4;

export function montarEntradaSkillMapeamento(d: DadosSkillMapeamento) {
  const ativos = d.pontos.filter((p) => p.status === "Ativo");
  const proximas = [...d.calendario]
    .filter((b) => b.fim >= d.hoje)
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .slice(0, BISSEMANAS_SKILL);
  const ponto = new Map(d.pontos.map((p) => [p.id, p]));
  const marca = new Map(d.ocupacao.map((o) => [`${o.ano}-${o.bissemana}-${o.pontoId}`, o]));
  const bissemanas = proximas.map((b) => {
    const livres: string[] = [];
    const reservados: { ponto: string; cliente: string | null }[] = [];
    let ocupados = 0;
    for (const p of ativos) {
      const o = marca.get(`${b.ano}-${b.numero}-${p.id}`);
      if (!o || o.status === "Livre") livres.push(p.codigo);
      else if (o.status === "Reservado")
        reservados.push({
          ponto: p.codigo,
          cliente: o.cliente,
          ...(o.origem === "venda" ? { proposta: o.vendaNumero } : {}),
        });
      else ocupados += 1;
    }
    return {
      bissemana: `B${b.codigoSige}`,
      ano: b.ano,
      numero: b.numero,
      inicio: b.inicio,
      fim: b.fim,
      dias_para_inicio: diasEntre(d.hoje, b.inicio),
      corte_liberacao: adicionarDias(b.inicio, -DIAS_CORTE_COLAGEM),
      em_andamento: b.inicio <= d.hoje,
      pontos_ativos: ativos.length,
      livres: livres.length,
      ocupados,
      reservados_sem_confirmacao: reservados,
      codigos_livres: livres.slice(0, MAX_LINHAS_SKILL),
    };
  });
  const colagens = d.ordensColagem
    .filter((o) => !["Concluída", "Cancelada"].includes(o.status))
    .map((o) => {
      const p = o.pontoId ? ponto.get(o.pontoId) : undefined;
      const b = d.calendario.find(
        (c) => c.ano === o.bissemanaAno && c.numero === o.bissemanaNumero,
      );
      return {
        os: o.numero,
        situacao: o.status,
        cliente: o.cliente,
        ponto: p?.codigo ?? null,
        bairro: p?.bairro || null,
        cidade: p?.cidade || null,
        endereco: p?.endereco || null,
        bissemana: b ? `B${b.codigoSige}` : null,
        data_prevista: o.dataPrevista,
      };
    })
    .sort((a, b) => (a.data_prevista ?? "9999").localeCompare(b.data_prevista ?? "9999"));

  return {
    data_referencia: d.hoje,
    tipos_de_midia: [...new Set(ativos.map((p) => p.tipoNome).filter(Boolean))],
    bissemanas,
    ordens_de_colagem_abertas: corta(colagens),
    pontos: corta(
      ativos.map((p) => ({
        codigo: p.codigo,
        tipo: p.tipoNome,
        bairro: p.bairro || null,
        cidade: p.cidade || null,
      })),
    ),
    premissas: [
      "Sem marca na bi-semana = ponto Livre. Reservado = sem confirmação; Ocupado = vendido/confirmado.",
      "Desde 04/12/2026 a venda marca a ocupação: proposta Enviada (dentro da validade) = Reservado, pedido = Ocupado; a marcação à mão continua para o que é de fora do app. Itens antigos com ponto em texto livre não marcam.",
      `Corte da liberação da colagem = ${DIAS_CORTE_COLAGEM} dias antes do início da bi-semana (corte_liberacao); o app avisa o Comercial 48 h antes do corte quando o pedido ainda não tem liberação.`,
      "Ordem de colagem nasce do item de Mídia OOH do pedido liberado (com ponto e bi-semana quando o texto do item identifica o ponto).",
      "Foto de comprovação da colagem é uma etapa da ordem, sem foto anexada na própria ordem.",
    ],
  };
}

// ---------- Criação ----------
export interface DadosSkillCriacao {
  hoje: string;
  briefings: Briefing[];
  cis: Ci[];
  paineis: Painel[];
  vinhetas: Vinheta[];
}

/** Vinhetas ending within this many days (or already over) are listed. */
export const DIAS_VINHETA_VENCENDO = 3;

export function montarEntradaSkillCriacao(d: DadosSkillCriacao) {
  const vazios = (b: Briefing) =>
    (
      [
        ["descrição", b.descricao],
        ["formatos/medidas", b.formatos],
        ["identidade visual", b.identidade],
        ["prazo", b.prazo ?? ""],
      ] as const
    )
      .filter(([, v]) => !v.trim())
      .map(([k]) => k);
  const briefings = d.briefings
    .filter((b) => b.destino === "criacao" && b.status !== "concluido")
    .map((b) => ({
      briefing: b.numero,
      cliente: b.cliente,
      titulo: b.titulo,
      situacao: b.status === "novo" ? "NOVO" : "EM_ANDAMENTO",
      vendedor: b.vendedor || null,
      responsavel: b.responsavelNome || null,
      prazo: b.prazo,
      dias_para_prazo: b.prazo ? diasEntre(d.hoje, b.prazo) : null,
      dias_aberto: Math.max(0, diasEntre(b.createdAt, d.hoje)),
      campos_vazios: vazios(b),
      briefing_completo: vazios(b).length === 0,
      formatos: resumo(b.formatos, 200) || null,
    }))
    .sort((a, b) => (a.dias_para_prazo ?? 9999) - (b.dias_para_prazo ?? 9999));

  const painelCodigo = new Map(d.paineis.map((p) => [p.id, p.codigo || p.nome]));
  const cis = d.cis
    .filter((c) => c.paineis.some((p) => p.status === "pendente"))
    .map((c) => ({
      ci: c.rotulo,
      cliente: c.cliente,
      tipo: c.tipo,
      inicio: c.inicio,
      fim: c.fim,
      dias_para_inicio: c.inicio ? diasEntre(d.hoje, c.inicio) : null,
      paineis_pendentes: c.paineis
        .filter((p) => p.status === "pendente")
        .map((p) => painelCodigo.get(p.painelId) ?? "?"),
      renovacao: c.paineis.some((p) => p.renovacao),
    }))
    .sort((a, b) => (a.dias_para_inicio ?? 9999) - (b.dias_para_inicio ?? 9999));

  const vencendo = d.vinhetas
    .filter((v) => v.tipo !== "indisponivel" && v.fim)
    .map((v) => ({ v, dias: diasEntre(d.hoje, v.fim!) }))
    .filter(({ dias }) => dias <= DIAS_VINHETA_VENCENDO)
    .sort((a, b) => a.dias - b.dias)
    .map(({ v, dias }) => ({
      painel: painelCodigo.get(v.painelId) ?? "?",
      posicao: v.posicao,
      cliente: v.cliente,
      ci: v.ci || null,
      tipo: v.tipo,
      fim: v.fim,
      dias_para_vencer: dias,
      vencida: dias < 0,
    }));

  return {
    data_referencia: d.hoje,
    briefings_criacao_abertos: corta(briefings),
    cis_aguardando_criacao: corta(cis),
    vinhetas_vencendo_ou_vencidas: corta(vencendo),
    paineis: d.paineis.map((p) => ({
      codigo: p.codigo,
      nome: p.nome,
      espacos: p.espacos,
      ocupados: d.vinhetas.filter((v) => v.painelId === p.id).length,
    })),
    premissas: [
      "briefing_completo = descrição, formatos/medidas, identidade visual e prazo preenchidos (o texto, logo e formato do painel ficam dentro desses campos).",
      "cis_aguardando_criacao: CIs com painel esperando a Criação aprovar (entrar no painel) ou recusar.",
      "vinhetas_vencendo_ou_vencidas: vinhetas no ar que terminam em até 3 dias ou já passaram do fim e não foram retiradas.",
      "Saída técnica de serviços liberados e impressão 3D não são registradas no sistema: diga que essas frentes ficam sem dados.",
    ],
  };
}
