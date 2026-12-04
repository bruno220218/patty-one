import { faltaSemCompra, type CompraACaminho, type FaltaDaOrdem } from "./estoque-rules";
import { adicionarDias } from "./planejamento-rules";

// Compras (0059): pure rules for the purchase order, the WhatsApp text and the buying suggestions.

export const STATUS_PEDIDO_COMPRA = [
  "Rascunho",
  "Aguardando aprovação",
  "Aprovado",
  "Enviado",
  "Recebido parcial",
  "Recebido",
  "Cancelado",
] as const;
export type StatusPedidoCompra = (typeof STATUS_PEDIDO_COMPRA)[number];

export const STATUS_SOLICITACAO = ["Aberta", "Em compra", "Atendida", "Cancelada"] as const;
export type StatusSolicitacao = (typeof STATUS_SOLICITACAO)[number];

/** Open purchase orders: still waiting for something (counted as "a caminho" once approved). */
export const PEDIDO_EM_ABERTO: readonly StatusPedidoCompra[] = [
  "Rascunho",
  "Aguardando aprovação",
  "Aprovado",
  "Enviado",
  "Recebido parcial",
];

/** A note can be received only on an approved or sent order (database: receber_pedido_compra). */
export const podeReceber = (status: StatusPedidoCompra) =>
  status === "Aprovado" || status === "Enviado" || status === "Recebido parcial";

/** Supplier lead time when the app hasn't learned it yet (no order sent and received). */
export const PRAZO_PADRAO_DIAS = 7;
/** "Compre até" this close (or past) is urgent. */
export const DIAS_URGENTE = 2;

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** "28", "30/60/90", "30 60", "à vista" or "0" → days after the note; null when it doesn't read. */
export function lerParcelas(texto: string): number[] | null {
  const t = texto.trim().toLowerCase();
  if (!t) return null;
  if (/^(a|à)\s*vista$/.test(t)) return [0];
  const partes = t
    .replace(/dias?/g, "")
    .split(/[\s/;,+]+/)
    .filter(Boolean);
  if (!partes.length || partes.length > 12) return null;
  const dias = partes.map((p) => Number(p));
  if (dias.some((d) => !Number.isInteger(d) || d < 0 || d > 365)) return null;
  return dias;
}

export function textoParcelas(dias: readonly number[]): string {
  if (!dias.length || (dias.length === 1 && dias[0] === 0)) return "À vista";
  return `${dias.join("/")} dias`;
}

export interface ItemPedidoCompraTexto {
  codigo: string;
  produto: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  especificacao?: string | null;
}

export const totalItensCompra = (
  itens: readonly Pick<ItemPedidoCompraTexto, "quantidade" | "valorUnitario">[],
) => r2(itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0));

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/** The order as a message to paste in the supplier's WhatsApp. */
export function mensagemPedidoCompra(p: {
  numero: number;
  empresa?: string | null;
  fornecedor: string;
  dataPrometida: string | null;
  parcelasDias: readonly number[];
  observacao: string | null;
  itens: readonly ItemPedidoCompraTexto[];
}): string {
  const linhas = [
    `*Pedido de compra nº ${p.numero}*${p.empresa ? ` · ${p.empresa}` : ""}`,
    `Fornecedor: ${p.fornecedor}`,
    "",
    ...p.itens.map((i, n) => {
      const base = `${n + 1}. ${i.produto} — ${qtd(i.quantidade)} ${i.unidade} × ${brl(i.valorUnitario)} = ${brl(r2(i.quantidade * i.valorUnitario))}`;
      return i.especificacao ? `${base}\n   ${i.especificacao}` : base;
    }),
    "",
    `*Total: ${brl(totalItensCompra(p.itens))}*`,
    `Pagamento: ${textoParcelas(p.parcelasDias)}`,
  ];
  if (p.dataPrometida) linhas.push(`Entrega combinada: ${dataBR(p.dataPrometida)}`);
  if (p.observacao) linhas.push(`Obs.: ${p.observacao}`);
  linhas.push("", "Por favor, coloque o número do pedido na nota fiscal.");
  return linhas.join("\n");
}

/** wa.me link with the text; Brazilian numbers without 55 get it. Null without a usable number. */
export function linkWhatsApp(telefone: string | null | undefined, texto: string): string | null {
  let d = (telefone ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (d.length < 12) return null;
  return `https://wa.me/${d}?text=${encodeURIComponent(texto)}`;
}

// ---------- Sugestões de compra ----------

export interface ProdutoParaSugestao {
  id: string;
  codigo: string;
  nome: string;
  unidade: string;
  fornecedorId: string | null;
  fornecedor: string | null;
  saldo: number;
  estoqueMinimo: number | null;
  /** Reserved − balance + minimum (view v_previsao.falta_com_minimo). */
  faltaComMinimo: number;
}

export type UrgenciaCompra = "atrasada" | "urgente" | "no_prazo" | "minimo";

export interface SugestaoCompra {
  produtoId: string;
  codigo: string;
  nome: string;
  unidade: string;
  fornecedorId: string | null;
  fornecedor: string | null;
  /** What to buy now: shortage (with the minimum) minus what's already on the way. */
  comprar: number;
  aCaminho: number;
  chegaEm: string | null;
  /** Already asked for in open solicitações (not bought yet). */
  solicitado: number;
  /** Ordens with a shortage nobody bought, earliest first. */
  ordens: { numero: number | null; dataPrevista: string | null; falta: number }[];
  precisaEm: string | null;
  prazoDias: number;
  /** True when the lead time comes from this supplier's history. */
  prazoAprendido: boolean;
  compreAte: string | null;
  urgencia: UrgenciaCompra;
}

const ORDEM_URGENCIA: Record<UrgenciaCompra, number> = {
  atrasada: 0,
  urgente: 1,
  no_prazo: 2,
  minimo: 3,
};

/**
 * Per product, what to buy and until when: the shortages of the ordens (after the balance and the
 * purchases on the way, see faltasPorOrdem) and the minimum stock. "Compre até" = earliest ordem
 * date with an unbought shortage − the supplier's lead time (learned, or PRAZO_PADRAO_DIAS).
 */
export function sugestoesCompra(entrada: {
  hoje: string;
  produtos: readonly ProdutoParaSugestao[];
  faltas: readonly FaltaDaOrdem[];
  aCaminho: ReadonlyMap<string, CompraACaminho>;
  prazoPorFornecedor: ReadonlyMap<string, number>;
  solicitadoPorProduto?: ReadonlyMap<string, number>;
}): SugestaoCompra[] {
  const faltasPorProduto = new Map<string, FaltaDaOrdem[]>();
  for (const f of entrada.faltas) {
    if (faltaSemCompra(f) <= 0) continue;
    faltasPorProduto.set(f.produtoId, [...(faltasPorProduto.get(f.produtoId) ?? []), f]);
  }
  const lista: SugestaoCompra[] = [];
  for (const p of entrada.produtos) {
    const caminho = entrada.aCaminho.get(p.id);
    const aCaminho = Math.max(0, caminho?.quantidade ?? 0);
    const comprar = r3(Math.max(0, p.faltaComMinimo - aCaminho));
    if (comprar <= 0) continue;
    const ordens = (faltasPorProduto.get(p.id) ?? [])
      .map((f) => ({
        numero: f.ordemNumero,
        dataPrevista: f.dataPrevista,
        falta: faltaSemCompra(f),
      }))
      .sort((a, b) => (a.dataPrevista ?? "9999").localeCompare(b.dataPrevista ?? "9999"));
    const precisaEm = ordens.find((o) => o.dataPrevista)?.dataPrevista ?? null;
    const aprendido = p.fornecedorId ? entrada.prazoPorFornecedor.get(p.fornecedorId) : undefined;
    const prazoDias = aprendido !== undefined ? Math.ceil(aprendido) : PRAZO_PADRAO_DIAS;
    const compreAte = precisaEm ? adicionarDias(precisaEm, -prazoDias) : null;
    const urgencia: UrgenciaCompra = !compreAte
      ? ordens.length
        ? "urgente"
        : "minimo"
      : compreAte < entrada.hoje
        ? "atrasada"
        : compreAte <= adicionarDias(entrada.hoje, DIAS_URGENTE)
          ? "urgente"
          : "no_prazo";
    lista.push({
      produtoId: p.id,
      codigo: p.codigo,
      nome: p.nome,
      unidade: p.unidade,
      fornecedorId: p.fornecedorId,
      fornecedor: p.fornecedor,
      comprar,
      aCaminho: r3(aCaminho),
      chegaEm: caminho?.chegaEm ?? null,
      solicitado: r3(entrada.solicitadoPorProduto?.get(p.id) ?? 0),
      ordens,
      precisaEm,
      prazoDias,
      prazoAprendido: aprendido !== undefined,
      compreAte,
      urgencia,
    });
  }
  return lista.sort(
    (a, b) =>
      ORDEM_URGENCIA[a.urgencia] - ORDEM_URGENCIA[b.urgencia] ||
      (a.compreAte ?? "9999").localeCompare(b.compreAte ?? "9999") ||
      a.codigo.localeCompare(b.codigo),
  );
}

type WithFuncoes = { funcoes: readonly string[] } | null | undefined;
/** Approves purchase orders (database: estoque.pode_aprovar_compra). */
export const canAprovarCompra = (user: WithFuncoes) =>
  Boolean(user && user.funcoes.some((f) => f === "gestor" || f === "direcao"));
