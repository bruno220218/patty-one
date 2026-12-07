/**
 * Comercial (vindo do PattyOne): totals of propostas/pedidos, situations and the reader for
 * the SIGE commercial history exports. Pure functions, tested in comercial-rules.test.ts.
 */
import { parseCsv } from "./csv";
import type { CurrentUser } from "./types";

export type TipoVenda = "proposta" | "pedido";

export const CATEGORIAS_ITEM = ["Mídia OOH", "Produção", "Serviço", "Item livre"] as const;
export type CategoriaItem = (typeof CATEGORIAS_ITEM)[number];

export const STATUS_VENDA = {
  proposta: ["Rascunho", "Enviada", "Aprovada", "Recusada"],
  pedido: ["Aberto", "Em andamento", "Concluído", "Cancelado"],
} as const satisfies Record<TipoVenda, readonly string[]>;

export const NOME_TIPO_VENDA: Record<TipoVenda, string> = {
  proposta: "Proposta",
  pedido: "Pedido",
};

/** Comercial and gestão create and edit propostas/pedidos (database rule: can_vender). */
export function canVender(user: CurrentUser | null | undefined): boolean {
  return Boolean(user && user.funcoes.some((f) => f === "gestor" || f === "comercial"));
}

export type ItemCalc = { quantidade: number; valorUnitario: number; desconto: number };

const arred = (n: number) => Math.round(n * 100) / 100;

/** Quantity × unit price − discount, never below zero. */
export function totalItem(i: ItemCalc): number {
  return arred(Math.max(0, (i.quantidade || 0) * (i.valorUnitario || 0) - (i.desconto || 0)));
}

/** The overall discount can't exceed the subtotal. */
export function totaisVenda(itens: ItemCalc[], descontoGeral: number) {
  const subtotal = arred(itens.reduce((s, i) => s + totalItem(i), 0));
  const desconto = arred(Math.min(subtotal, Math.max(0, descontoGeral || 0)));
  return { subtotal, desconto, total: arred(subtotal - desconto) };
}

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "1.234,56" → 1234.56; anything unreadable → 0. */
export function parseValor(v: string): number {
  const limpo = v.trim().replace(/\s|R\$/g, "");
  if (!limpo) return 0;
  const n = Number(limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo);
  return Number.isFinite(n) ? n : 0;
}

/** 1234.5 → "1234,5"; 0 → "" (empty field in the form). */
export const valorParaCampo = (n: number | null | undefined) =>
  n ? String(n).replace(".", ",") : "";

export type ItemForm = {
  /** Saved item's id (kept on save since 0034, so orders can point at it); absent when new. */
  id?: string;
  categoria: CategoriaItem;
  descricao: string;
  ponto: string;
  /** Registered point (0065); with it the sale marks the occupancy. */
  pontoId?: string | null;
  /** Outdoor: chosen bi-weeks as ano*100+número (0065); the dates come from the calendar. */
  bissemanas?: number[] | null;
  periodoInicio: string;
  periodoFim: string;
  quantidade: string;
  valorUnitario: string;
  desconto: string;
};

export const itemVazio = (): ItemForm => ({
  categoria: "Mídia OOH",
  descricao: "",
  ponto: "",
  periodoInicio: "",
  periodoFim: "",
  quantidade: "1",
  valorUnitario: "",
  desconto: "",
});

export const calcDoItem = (i: ItemForm): ItemCalc => ({
  quantidade: parseValor(i.quantidade),
  valorUnitario: parseValor(i.valorUnitario),
  desconto: parseValor(i.desconto),
});

/** First problem that blocks saving, or null. */
export function validarVenda(dados: {
  empresaId: string;
  cadastroId: string | null;
  itens: ItemForm[];
}): string | null {
  if (!dados.empresaId) return "Escolha a empresa do grupo.";
  if (!dados.cadastroId) return "Escolha o cliente.";
  if (dados.itens.length === 0) return "Inclua pelo menos um item.";
  for (const [k, i] of dados.itens.entries()) {
    if (!i.descricao.trim()) return `O item ${k + 1} precisa de descrição.`;
    if (parseValor(i.quantidade) <= 0)
      return `A quantidade do item ${k + 1} precisa ser maior que zero.`;
    if (i.periodoInicio && i.periodoFim && i.periodoFim < i.periodoInicio)
      return `No item ${k + 1}, o fim do período vem antes do início.`;
  }
  return null;
}

/** A proposta can become a pedido once: not refused and no pedido generated yet. */
export function podeGerarPedido(v: {
  tipo: TipoVenda;
  status: string;
  pedidoGeradoId: string | null;
}) {
  return v.tipo === "proposta" && v.status !== "Recusada" && !v.pedidoGeradoId;
}

// ---------- Histórico comercial do SIGE ----------

export type HistoricoTipo = "proposta" | "contrato" | "reserva";

export type HistoricoSige = {
  chave_sige: string;
  tipo: HistoricoTipo;
  numero_sige: string;
  autorizacao_sige: string | null;
  contrato_sige: string | null;
  proposta_numero_sige: string | null;
  cliente_nome: string;
  empresa_nome: string | null;
  empresa_origem: "arquivo" | "proposta" | null;
  data_documento: string;
  valor: number;
  valor_liquido: number | null;
  vendedor: string | null;
  status_sige: string;
  tipo_servico: string | null;
  fontes: string[];
  dados_sige: Record<string, Record<string, string>>;
};

const texto = (v?: string): string | null => (v?.trim() && v.trim() !== "-" ? v.trim() : null);

/** "R$ 1.234,56" → 1234.56. Throws on anything else. */
export function moedaSige(valor: string): number {
  const limpo = valor
    .replace(/R\$|\s/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) throw new Error(`Valor inválido: ${valor}`);
  return Number(limpo);
}

/** "31/12/2025" → "2025-12-31". Throws on invalid dates. */
export function dataSige(valor: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor.trim());
  if (!m) throw new Error(`Data inválida: ${valor}`);
  const [, dia, mes, ano] = m;
  const iso = `${ano}-${mes}-${dia}`;
  const d = new Date(`${iso}T12:00:00Z`);
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== iso)
    throw new Error(`Data inválida: ${valor}`);
  return iso;
}

/**
 * Reads the SIGE exports (propostas, contratos, reservas) into one record per document.
 * Contracts and reservations appearing in several files are merged by authorization number;
 * a contract takes the company from the single proposta with the same authorization.
 */
export function prepararHistoricoSige(
  arquivos: { name: string; content: string }[],
): HistoricoSige[] {
  const registros = new Map<string, HistoricoSige>();
  for (const arquivo of arquivos) {
    const { headers, rows } = parseCsv(arquivo.content);
    const proposta = headers.includes("Orc.");
    const contrato = headers.includes("Contrato");
    const obrigatorias = proposta
      ? ["#", "Orc.", "Empresa", "Cliente", "Data", "Total", "Status", "Autorização"]
      : ["#", "Autorização", "Fantasia", "Data", "Valor", "Status"];
    if (obrigatorias.some((c) => !headers.includes(c)))
      throw new Error(`${arquivo.name}: colunas incompatíveis com o histórico comercial SIGE.`);
    for (const [index, raw] of rows.entries()) {
      const numero = texto(proposta ? raw["Orc."] : raw["Autorização"]);
      const cliente = texto(proposta ? raw["Cliente"] : raw["Fantasia"]);
      const status = texto(raw["Status"]);
      if (!numero || !/^\d+$/.test(numero) || !cliente || !status)
        throw new Error(
          `${arquivo.name}, linha ${index + 2}: número, cliente ou situação inválidos.`,
        );
      const chave = `${proposta ? "proposta" : "autorizacao"}:${numero}`;
      const linha: HistoricoSige = {
        chave_sige: chave,
        tipo: proposta ? "proposta" : status === "RESERVA" ? "reserva" : "contrato",
        numero_sige: numero,
        autorizacao_sige: proposta ? texto(raw["Autorização"]) : numero,
        contrato_sige: contrato ? texto(raw["Contrato"]) : null,
        proposta_numero_sige: null,
        cliente_nome: cliente,
        empresa_nome: proposta ? texto(raw["Empresa"]) : null,
        empresa_origem: proposta ? "arquivo" : null,
        data_documento: dataSige(raw["Data"] ?? ""),
        valor: moedaSige((proposta ? raw["Total"] : raw["Valor"]) ?? ""),
        valor_liquido: contrato ? moedaSige(raw["Valor líquido"] ?? "") : null,
        vendedor: texto(raw["Vendedor"]),
        status_sige: status,
        tipo_servico: proposta ? texto(raw["Tipo"]) : null,
        fontes: [arquivo.name],
        dados_sige: { [arquivo.name]: raw },
      };
      const atual = registros.get(chave);
      if (!atual) {
        registros.set(chave, linha);
        continue;
      }
      if (
        atual.cliente_nome !== linha.cliente_nome ||
        atual.data_documento !== linha.data_documento ||
        atual.valor !== linha.valor
      )
        throw new Error(`Autorização ${numero}: dados conflitantes entre arquivos.`);
      // The contract export has the richer fields, whatever the upload order.
      const preferido = contrato ? linha : atual;
      registros.set(chave, {
        ...preferido,
        fontes: [...new Set([...atual.fontes, arquivo.name])],
        dados_sige: { ...atual.dados_sige, ...linha.dados_sige },
      });
    }
  }
  const linhas = [...registros.values()];
  for (const r of linhas.filter((l) => l.tipo !== "proposta")) {
    const propostas = linhas.filter(
      (p) => p.tipo === "proposta" && p.autorizacao_sige === r.numero_sige,
    );
    const p = propostas.length === 1 ? propostas[0] : undefined;
    if (p) {
      r.proposta_numero_sige = p.numero_sige;
      r.empresa_nome = p.empresa_nome;
      r.empresa_origem = "proposta";
    }
  }
  return linhas;
}

/** Latest date the PCP set in "Solicitar prazo" (the liberação's data de entrega), or null. */
export function ultimoPrazo(prazos: { status: string; prazo: string | null }[]): string | null {
  return prazos.filter((p) => p.status === "respondido" && p.prazo).at(-1)?.prazo ?? null;
}

/** The list of sellers, keeping a name already saved that is no longer on it. */
export function opcoesVendedor(lista: string[], atual: string): string[] {
  // Exact match: the select only shows a value that equals one of its options.
  if (!atual || lista.includes(atual)) return lista;
  return [atual, ...lista];
}

// ---------- Item Mídia OOH: produto (tipo de mídia) e bi-semana ----------

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** The product (tipo de mídia) the item's description starts with, or "" (longest name wins). */
export function produtoDoItem(descricao: string, produtos: readonly string[]): string {
  const d = semAcento(descricao);
  return (
    [...produtos]
      .sort((a, b) => b.length - a.length)
      .find((p) => {
        const n = semAcento(p);
        return n !== "" && (d === n || d.startsWith(`${n} `) || d.startsWith(`${n}-`));
      }) ?? ""
  );
}

/**
 * The description after picking a product: the product replaces the one it started with; any
 * other text the seller typed is kept after " - ".
 */
export function descricaoComProduto(
  descricao: string,
  produto: string,
  produtos: readonly string[],
): string {
  const atual = produtoDoItem(descricao, produtos);
  const resto = (atual ? descricao.trim().slice(atual.length) : descricao)
    .trim()
    .replace(/^-\s*/, "")
    .trim();
  if (!produto) return resto;
  return resto ? `${produto} - ${resto}` : produto;
}

/** Outdoor is sold by bi-semana. */
export const produtoPorBissemana = (produto: string) => semAcento(produto).includes("outdoor");

type Bissemana = { ano: number; numero: number; codigoSige: number; inicio: string; fim: string };

/** "02/27 · 28/12 a 10/01", like the Patty calendar. */
export function rotuloBissemanaVenda(b: Bissemana): string {
  const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return `${String(b.codigoSige).padStart(2, "0")}/${String(b.ano).slice(-2)} · ${dm(b.inicio)} a ${dm(b.fim)}`;
}

/** The bi-semana whose period is exactly the item's, if any. */
export function bissemanaDoPeriodo<T extends Bissemana>(
  calendario: readonly T[],
  inicio: string,
  fim: string,
): T | undefined {
  return calendario.find((b) => b.inicio === inicio && b.fim === fim);
}

/**
 * Bi-semanas offered on a proposta/pedido item: from the current one to about a year ahead
 * (27), plus the item's own one if it is outside that window. Oldest first.
 */
export function bissemanasParaVenda<T extends Bissemana>(
  calendario: readonly T[],
  hoje: string,
  atual?: T,
): T[] {
  const ordenado = [...calendario].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const i = ordenado.findIndex((b) => b.fim >= hoje);
  const janela = i < 0 ? [] : ordenado.slice(i, i + 27);
  if (atual && !janela.includes(atual)) janela.push(atual);
  return janela.sort((a, b) => a.inicio.localeCompare(b.inicio));
}

type PontoVenda = { codigo: string; nome: string; tipoNome: string; status: string };

/**
 * Points offered on a Mídia OOH item: active points of the chosen product (tipo de mídia), by
 * code, plus the point already on the item when it is not among them.
 */
export function pontosParaVenda<P extends PontoVenda>(
  pontos: readonly P[],
  produto: string,
  atual: string,
): { codigo: string; rotulo: string }[] {
  const tipo = semAcento(produto);
  if (!tipo) return [];
  const opcoes = pontos
    .filter((p) => p.codigo && p.status !== "Inativo" && semAcento(p.tipoNome) === tipo)
    .sort((a, b) => a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true }))
    .map((p) => ({ codigo: p.codigo, rotulo: `${p.codigo} — ${p.nome}` }));
  if (opcoes.length && atual.trim() && !opcoes.some((o) => o.codigo === atual)) {
    opcoes.unshift({ codigo: atual, rotulo: atual });
  }
  return opcoes;
}
