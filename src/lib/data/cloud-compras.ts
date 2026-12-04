import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { NotaNfe } from "./nfe-xml";
import {
  estoqueAusente,
  estoqueRepository,
  notaParaRpc,
  type ItemImportacao,
} from "./cloud-estoque";
import {
  sugestoesCompra,
  type StatusPedidoCompra,
  type StatusSolicitacao,
  type SugestaoCompra,
} from "./compras-rules";

// Compras (migration 0059): solicitações, pedidos de compra, recebimento pela nota e cotações.
const db = (supabase as unknown as SupabaseClient).schema("estoque");

function erro(error: { message: string; code?: string }): Error {
  if (estoqueAusente(error))
    return new Error("Compras ainda não está ligado: rode a migration 0059 no Supabase.");
  if (error.code === "23505") return new Error("Esta nota já foi importada.");
  return new Error(error.message || "Algo deu errado. Tente novamente.");
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
type Row = Record<string, unknown>;
const txt = (v: unknown) => (typeof v === "string" ? v : "");
const txtOuNull = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

export interface SolicitacaoCompra {
  id: string;
  numero: number;
  produtoId: string | null;
  codigo: string | null;
  material: string;
  descricao: string;
  quantidade: number;
  unidade: string;
  necessarioAte: string | null;
  ordemId: string | null;
  ordemNumero: number | null;
  observacao: string | null;
  status: StatusSolicitacao;
  pedidoId: string | null;
  pedidoNumero: number | null;
  motivoCancelamento: string | null;
  solicitadoPor: string | null;
  solicitadoPorNome: string;
  createdAt: string;
}

export interface PedidoCompra {
  id: string;
  numero: number;
  fornecedorId: string;
  fornecedor: string;
  fornecedorTelefone: string | null;
  empresaId: string | null;
  status: StatusPedidoCompra;
  dataPrometida: string | null;
  parcelasDias: number[];
  observacao: string | null;
  motivoDevolucao: string | null;
  motivoCancelamento: string | null;
  criadoPor: string | null;
  criadoPorNome: string;
  aprovadoPorNome: string | null;
  aprovadoEm: string | null;
  enviadoEm: string | null;
  recebidoEm: string | null;
  createdAt: string;
  total: number;
  itens: number;
  itensPendentes: number;
}

export interface ItemPedidoCompra {
  id: string;
  produtoId: string;
  codigo: string;
  produto: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  recebido: number;
  especificacao: string | null;
  ordemId: string | null;
  ordemNumero: number | null;
}

export interface CotacaoCompra {
  id: string;
  produtoId: string;
  codigo: string;
  produto: string;
  unidade: string;
  fornecedorId: string | null;
  fornecedor: string;
  valorUnitario: number;
  prazoDias: number | null;
  data: string;
  observacao: string | null;
  registradoPorNome: string;
}

export interface PrazoFornecedor {
  fornecedorId: string;
  pedidos: number;
  prazoMedioDias: number;
  prazoMaximoDias: number;
}

export interface SolicitacaoInput {
  produtoId: string | null;
  descricao: string;
  quantidade: number;
  unidade?: string;
  necessarioAte: string | null;
  ordemId: string | null;
  observacao: string;
}

export interface PedidoCompraInput {
  fornecedorId: string;
  empresaId: string | null;
  dataPrometida: string | null;
  parcelasDias: number[];
  observacao: string;
  itens: {
    produtoId: string;
    quantidade: number;
    valorUnitario: number;
    especificacao: string;
    ordemId: string | null;
  }[];
  /** Undefined keeps the solicitações already linked to the order. */
  solicitacoes?: string[];
}

const solicitacaoDaLinha = (r: Row): SolicitacaoCompra => ({
  id: txt(r["id"]),
  numero: Number(r["numero"]),
  produtoId: txtOuNull(r["produto_id"]),
  codigo: txtOuNull(r["codigo"]),
  material: txt(r["material"]),
  descricao: txt(r["descricao"]),
  quantidade: Number(r["quantidade"]),
  unidade: txt(r["unidade"]),
  necessarioAte: txtOuNull(r["necessario_ate"]),
  ordemId: txtOuNull(r["ordem_id"]),
  ordemNumero: num(r["ordem_numero"]),
  observacao: txtOuNull(r["observacao"]),
  status: txt(r["status"]) as StatusSolicitacao,
  pedidoId: txtOuNull(r["pedido_id"]),
  pedidoNumero: num(r["pedido_numero"]),
  motivoCancelamento: txtOuNull(r["motivo_cancelamento"]),
  solicitadoPor: txtOuNull(r["solicitado_por"]),
  solicitadoPorNome: txt(r["solicitado_por_nome"]),
  createdAt: txt(r["created_at"]),
});

const pedidoDaLinha = (r: Row): PedidoCompra => ({
  id: txt(r["id"]),
  numero: Number(r["numero"]),
  fornecedorId: txt(r["fornecedor_id"]),
  fornecedor: txt(r["fornecedor"]),
  fornecedorTelefone: txtOuNull(r["fornecedor_telefone"]),
  empresaId: txtOuNull(r["empresa_id"]),
  status: txt(r["status"]) as StatusPedidoCompra,
  dataPrometida: txtOuNull(r["data_prometida"]),
  parcelasDias: ((r["parcelas_dias"] as number[] | null) ?? []).map(Number),
  observacao: txtOuNull(r["observacao"]),
  motivoDevolucao: txtOuNull(r["motivo_devolucao"]),
  motivoCancelamento: txtOuNull(r["motivo_cancelamento"]),
  criadoPor: txtOuNull(r["criado_por"]),
  criadoPorNome: txt(r["criado_por_nome"]),
  aprovadoPorNome: txtOuNull(r["aprovado_por_nome"]),
  aprovadoEm: txtOuNull(r["aprovado_em"]),
  enviadoEm: txtOuNull(r["enviado_em"]),
  recebidoEm: txtOuNull(r["recebido_em"]),
  createdAt: txt(r["created_at"]),
  total: Number(r["total"] ?? 0),
  itens: Number(r["itens"] ?? 0),
  itensPendentes: Number(r["itens_pendentes"] ?? 0),
});

const itemDaLinha = (r: Row): ItemPedidoCompra => ({
  id: txt(r["id"]),
  produtoId: txt(r["produto_id"]),
  codigo: txt(r["codigo"]),
  produto: txt(r["produto"]),
  unidade: txt(r["unidade"]),
  quantidade: Number(r["quantidade"]),
  valorUnitario: Number(r["valor_unitario"]),
  recebido: Number(r["recebido"]),
  especificacao: txtOuNull(r["especificacao"]),
  ordemId: txtOuNull(r["ordem_id"]),
  ordemNumero: num(r["ordem_numero"]),
});

const cotacaoDaLinha = (r: Row): CotacaoCompra => ({
  id: txt(r["id"]),
  produtoId: txt(r["produto_id"]),
  codigo: txt(r["codigo"]),
  produto: txt(r["produto"]),
  unidade: txt(r["unidade"]),
  fornecedorId: txtOuNull(r["fornecedor_id"]),
  fornecedor: txt(r["fornecedor"]),
  valorUnitario: Number(r["valor_unitario"]),
  prazoDias: num(r["prazo_dias"]),
  data: txt(r["data"]),
  observacao: txtOuNull(r["observacao"]),
  registradoPorNome: txt(r["registrado_por_nome"]),
});

async function rpc(nome: string, args: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await db.rpc(nome, args);
  if (error) throw erro(error);
  return data;
}

export const comprasRepository = {
  /** Null when 0059 isn't applied yet. */
  async solicitacoes(limite = 500): Promise<SolicitacaoCompra[] | null> {
    const { data, error } = await db
      .from("v_solicitacoes")
      .select("*")
      .order("numero", { ascending: false })
      .limit(limite);
    if (error) {
      if (estoqueAusente(error)) return null;
      throw erro(error);
    }
    return ((data ?? []) as Row[]).map(solicitacaoDaLinha);
  },

  async abrirSolicitacao(s: SolicitacaoInput): Promise<string> {
    return (await rpc("abrir_solicitacao", {
      _dados: {
        produto_id: s.produtoId,
        descricao: s.descricao,
        quantidade: s.quantidade,
        unidade: s.unidade ?? null,
        necessario_ate: s.necessarioAte,
        ordem_id: s.ordemId,
        observacao: s.observacao,
      },
    })) as string;
  },

  async cancelarSolicitacao(id: string, motivo: string): Promise<void> {
    await rpc("cancelar_solicitacao", { _id: id, _motivo: motivo });
  },

  /** Null when 0059 isn't applied yet (or the person can't see purchase orders: empty list). */
  async pedidos(limite = 300): Promise<PedidoCompra[] | null> {
    const { data, error } = await db
      .from("v_pedidos_compra")
      .select("*")
      .order("numero", { ascending: false })
      .limit(limite);
    if (error) {
      if (estoqueAusente(error)) return null;
      throw erro(error);
    }
    return ((data ?? []) as Row[]).map(pedidoDaLinha);
  },

  async pedido(id: string): Promise<{ pedido: PedidoCompra; itens: ItemPedidoCompra[] } | null> {
    const [p, i] = await Promise.all([
      db.from("v_pedidos_compra").select("*").eq("id", id).maybeSingle(),
      db.from("v_pedidos_compra_itens").select("*").eq("pedido_id", id).order("ordem"),
    ]);
    if (p.error) throw erro(p.error);
    if (i.error) throw erro(i.error);
    if (!p.data) return null;
    return {
      pedido: pedidoDaLinha(p.data as Row),
      itens: ((i.data ?? []) as Row[]).map(itemDaLinha),
    };
  },

  async salvarPedido(id: string | null, p: PedidoCompraInput): Promise<string> {
    return (await rpc("salvar_pedido_compra", {
      _id: id,
      _dados: {
        fornecedor_id: p.fornecedorId,
        empresa_id: p.empresaId,
        data_prometida: p.dataPrometida,
        parcelas_dias: p.parcelasDias,
        observacao: p.observacao,
        itens: p.itens.map((i) => ({
          produto_id: i.produtoId,
          quantidade: i.quantidade,
          valor_unitario: i.valorUnitario,
          especificacao: i.especificacao,
          ordem_id: i.ordemId,
        })),
        ...(p.solicitacoes ? { solicitacoes: p.solicitacoes } : {}),
      },
    })) as string;
  },

  async enviarAprovacao(id: string): Promise<void> {
    await rpc("enviar_pedido_aprovacao", { _id: id });
  },

  async decidir(id: string, aprovar: boolean, motivo?: string): Promise<void> {
    await rpc("decidir_pedido_compra", { _id: id, _aprovar: aprovar, _motivo: motivo ?? null });
  },

  async marcarEnviado(id: string): Promise<void> {
    await rpc("marcar_pedido_enviado", { _id: id });
  },

  async cancelarPedido(id: string, motivo: string): Promise<void> {
    await rpc("cancelar_pedido_compra", { _id: id, _motivo: motivo });
  },

  /** Imports the note into the order: stock entry, received quantities and conta a pagar. */
  async receberPedido(
    pedidoId: string,
    nota: NotaNfe,
    fornecedorId: string,
    itens: ItemImportacao[],
  ): Promise<string> {
    return (await rpc("receber_pedido_compra", {
      _pedido: pedidoId,
      _nota: notaParaRpc(nota, fornecedorId, itens),
    })) as string;
  },

  async cotacoes(produtoId?: string, limite = 500): Promise<CotacaoCompra[] | null> {
    let q = db.from("v_cotacoes").select("*").order("data", { ascending: false }).limit(limite);
    if (produtoId) q = q.eq("produto_id", produtoId);
    const { data, error } = await q;
    if (error) {
      if (estoqueAusente(error)) return null;
      throw erro(error);
    }
    return ((data ?? []) as Row[]).map(cotacaoDaLinha);
  },

  async salvarCotacao(c: {
    produtoId: string;
    fornecedorId: string | null;
    fornecedorNome: string;
    valorUnitario: number;
    prazoDias: number | null;
    data: string;
    observacao: string;
  }): Promise<void> {
    await rpc("salvar_cotacao", {
      _dados: {
        produto_id: c.produtoId,
        fornecedor_id: c.fornecedorId,
        fornecedor_nome: c.fornecedorNome,
        valor_unitario: c.valorUnitario,
        prazo_dias: c.prazoDias,
        data: c.data,
        observacao: c.observacao,
      },
    });
  },

  async excluirCotacao(id: string): Promise<void> {
    await rpc("excluir_cotacao", { _id: id });
  },

  async prazos(): Promise<PrazoFornecedor[]> {
    const { data, error } = await db.from("v_prazo_fornecedor").select("*");
    if (error) {
      if (estoqueAusente(error)) return [];
      throw erro(error);
    }
    return ((data ?? []) as Row[]).map((r) => ({
      fornecedorId: txt(r["fornecedor_id"]),
      pedidos: Number(r["pedidos"]),
      prazoMedioDias: Number(r["prazo_medio_dias"]),
      prazoMaximoDias: Number(r["prazo_maximo_dias"]),
    }));
  },

  /** What to buy and until when (shortages per ordem + minimum stock − purchases on the way). */
  async sugestoes(hoje: string): Promise<SugestaoCompra[] | null> {
    const [produtos, previsao, faltas, aCaminho, prazos, solicitacoes] = await Promise.all([
      estoqueRepository.produtos(),
      estoqueRepository.previsao(),
      estoqueRepository.faltasPorOrdem(),
      estoqueRepository.comprasACaminho(),
      this.prazos(),
      this.solicitacoes(),
    ]);
    if (!produtos || !previsao) return null;
    const porId = new Map(produtos.map((p) => [p.id, p]));
    const solicitado = new Map<string, number>();
    for (const s of solicitacoes ?? []) {
      if (s.status !== "Aberta" || !s.produtoId) continue;
      solicitado.set(s.produtoId, (solicitado.get(s.produtoId) ?? 0) + s.quantidade);
    }
    return sugestoesCompra({
      hoje,
      produtos: previsao
        .filter((p) => p.ativo)
        .map((p) => ({
          id: p.id,
          codigo: p.codigo,
          nome: p.nome,
          unidade: p.unidade,
          fornecedorId: porId.get(p.id)?.fornecedorId ?? null,
          fornecedor: p.fornecedor,
          saldo: p.saldo,
          estoqueMinimo: p.estoqueMinimo,
          faltaComMinimo: p.faltaComMinimo,
        })),
      faltas: [...faltas.values()].flat(),
      aCaminho,
      prazoPorFornecedor: new Map(prazos.map((p) => [p.fornecedorId, p.prazoMedioDias])),
      solicitadoPorProduto: solicitado,
    });
  },
};
