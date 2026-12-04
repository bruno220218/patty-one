/**
 * Estoque (etapa 1, migration 0046): sectors and code prefixes, who may move stock or see costs,
 * the spreadsheet columns for import/export and the on-screen search. Pure functions, tested in
 * estoque-rules.test.ts. Dates are "YYYY-MM-DD".
 */

/** Code prefix of each sector: the system completes the number (06 → 06.0001, 06.0002…). */
export const SETORES_ESTOQUE = [
  { prefixo: "01", nome: "Impressão" },
  { prefixo: "02", nome: "Serralheria" },
  { prefixo: "03", nome: "Projetos" },
  { prefixo: "04", nome: "Corte" },
  { prefixo: "05", nome: "Matéria-prima" },
  { prefixo: "06", nome: "Insumos" },
  { prefixo: "07", nome: "Ferramentas" },
  { prefixo: "08", nome: "EPI" },
  { prefixo: "09", nome: "Limpeza e Copa" },
  { prefixo: "10", nome: "Escritório" },
] as const;

/** The three divisions of the Produtos tab (0055). Independent of the sector, which stays in the code. */
export const CATEGORIAS_ESTOQUE = [
  { valor: "materia_prima", nome: "Matéria-prima" },
  { valor: "insumo", nome: "Insumos" },
  { valor: "ferramenta_epi", nome: "Ferramentas/EPI" },
] as const;
export type CategoriaEstoque = (typeof CATEGORIAS_ESTOQUE)[number]["valor"];
export const nomeCategoria = (c: string | null) =>
  CATEGORIAS_ESTOQUE.find((x) => x.valor === c)?.nome ?? c ?? "—";

/** Category a new product gets when none is chosen (same rule as estoque.categoria_padrao, by sector). */
export function categoriaPadrao(setor: string): CategoriaEstoque {
  if (setor === "07" || setor === "08") return "ferramenta_epi";
  if (setor === "01" || setor === "02" || setor === "05") return "materia_prima";
  return "insumo";
}

export const UNIDADES_ESTOQUE = [
  "un",
  "m",
  "m²",
  "chapa",
  "rolo",
  "barra",
  "litro",
  "kg",
  "caixa",
  "par",
] as const;
export type UnidadeEstoque = (typeof UNIDADES_ESTOQUE)[number];

export const TIPOS_MOVIMENTO = ["Entrada", "Baixa", "Devolução", "Perda", "Ajuste"] as const;
export type TipoMovimento = (typeof TIPOS_MOVIMENTO)[number];

export const MOTIVOS_PERDA = ["Retrabalho", "Produto defeituoso", "Outro"] as const;
export type MotivoPerda = (typeof MOTIVOS_PERDA)[number];

type WithFuncoes = { funcoes: readonly string[] } | null | undefined;
const tem = (user: WithFuncoes, ...funcoes: string[]) =>
  Boolean(user && user.funcoes.some((f) => funcoes.includes(f)));

/** Products, entries, baixas, devoluções, perdas and import (database: estoque.pode_movimentar). */
export const canMovimentarEstoque = (user: WithFuncoes) =>
  tem(user, "gestor", "direcao", "estoque");

/** Costs and prices paid (database: estoque.pode_ver_custo; the views return null otherwise). */
export const canVerCustoEstoque = (user: WithFuncoes) =>
  tem(user, "gestor", "direcao", "estoque", "financeiro", "projetos_especiais", "comercial");

/** Only gestão deletes a wrong entry (database: estoque.excluir_movimento). */
export const canExcluirMovimento = (user: WithFuncoes) => tem(user, "gestor");

export function nomeDoSetor(prefixo: string): string {
  return SETORES_ESTOQUE.find((s) => s.prefixo === prefixo)?.nome ?? prefixo;
}

/** Stock changes in the balance: Baixa and Perda subtract; Ajuste carries its own sign. */
export function sinalMovimento(tipo: TipoMovimento, quantidade: number): number {
  return tipo === "Baixa" || tipo === "Perda" ? -quantidade : quantidade;
}

const NUM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
export const formatQtd = (n: number) => NUM.format(n);
export const formatCusto = (n: number | null) => (n === null ? "—" : BRL.format(n));

/** "1.234,5" / "1234.5" / "12,50" → number; empty or invalid → null. */
export function lerNumero(texto: string | null | undefined): number | null {
  const s = (texto ?? "").trim().replace(/\s|R\$/g, "");
  if (!s) return null;
  const normal = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(normal);
  return Number.isFinite(n) ? n : null;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Search by name, code, sector or supplier, ignoring accents and case. */
export function filtrarProdutos<
  T extends {
    nome: string;
    codigo: string;
    setorNome: string;
    fornecedor: string | null;
    largura?: number | null;
    comprimento?: number | null;
    caracteristica?: string | null;
  },
>(produtos: T[], busca: string, setor: string): T[] {
  const termo = semAcento(busca);
  return produtos.filter(
    (p) =>
      (!setor || p.codigo.startsWith(`${setor}.`)) &&
      (!termo ||
        semAcento(
          [
            p.nome,
            p.codigo,
            p.setorNome,
            p.fornecedor ?? "",
            p.caracteristica ?? "",
            formatMedida(p.largura ?? null, p.comprimento ?? null) ?? "",
          ].join(" "),
        ).includes(termo)),
  );
}

/**
 * Size of the material in meters (0054): "1,06 x 65 m", only width "1,06 m", only length "65 m";
 * null when neither is filled.
 */
export function formatMedida(largura: number | null, comprimento: number | null): string | null {
  if (largura === null && comprimento === null) return null;
  if (largura !== null && comprimento !== null)
    return `${formatQtd(largura)} x ${formatQtd(comprimento)} m`;
  return `${formatQtd((largura ?? comprimento)!)} m`;
}

// ---------- Spreadsheet (import and export use the same columns) ----------
export const COLUNAS_PLANILHA_ESTOQUE = [
  "codigo",
  "produto",
  "setor",
  "unidade",
  "quantidade",
  "custo",
  "fornecedor",
  "lote",
  "minimo",
  "observacao",
  "largura",
  "comprimento",
  "caracteristica",
] as const;

export interface LinhaPlanilhaEstoque {
  codigo: string;
  produto: string;
  setor: string;
  unidade: string;
  quantidade: string;
  custo: string;
  fornecedor: string;
  lote: string;
  minimo: string;
  observacao: string;
  largura: string;
  comprimento: string;
  caracteristica: string;
}

/** Accepted header spellings (accents/case ignored) for each column. */
const APELIDOS: Record<keyof LinhaPlanilhaEstoque, string[]> = {
  codigo: ["codigo", "cod", "código"],
  produto: ["produto", "material", "nome", "descricao"],
  setor: ["setor", "prefixo", "grupo"],
  unidade: ["unidade", "un", "und"],
  quantidade: ["quantidade", "qtd", "qtde", "saldo", "estoque"],
  custo: ["custo", "valor", "valor unitario", "ultimo valor pago", "preco"],
  fornecedor: ["fornecedor"],
  lote: ["lote"],
  minimo: ["minimo", "estoque minimo"],
  observacao: ["observacao", "obs", "observacoes"],
  largura: ["largura", "larg"],
  comprimento: ["comprimento", "comp", "metragem"],
  caracteristica: ["caracteristica", "caracteristicas", "especificacao"],
};

/**
 * Spreadsheet rows (parsed CSV with any of the accepted headers) → import rows. Rows without a
 * product name are dropped; numbers keep the text so the database reports bad values per row.
 */
export function linhasDaPlanilha(rows: Record<string, string>[]): LinhaPlanilhaEstoque[] {
  const [primeira] = rows;
  if (!primeira) return [];
  const headers = Object.keys(primeira);
  const coluna = (campo: keyof LinhaPlanilhaEstoque) =>
    headers.find((h) => APELIDOS[campo].map(semAcento).includes(semAcento(h)));
  const mapa = Object.fromEntries(COLUNAS_PLANILHA_ESTOQUE.map((c) => [c, coluna(c)])) as Record<
    keyof LinhaPlanilhaEstoque,
    string | undefined
  >;
  if (!mapa.produto) throw new Error("A planilha precisa de uma coluna “produto”.");
  const num = (v: string) => {
    const n = lerNumero(v);
    return n === null ? v.trim() : String(n);
  };
  return rows
    .map((r) => {
      const get = (c: keyof LinhaPlanilhaEstoque) => (mapa[c] ? (r[mapa[c]] ?? "").trim() : "");
      return {
        codigo: get("codigo"),
        produto: get("produto").replace(/\s+/g, " "),
        setor: get("setor"),
        unidade: get("unidade"),
        quantidade: num(get("quantidade")),
        custo: num(get("custo")),
        fornecedor: get("fornecedor"),
        lote: get("lote"),
        minimo: num(get("minimo")),
        observacao: get("observacao"),
        largura: num(get("largura")),
        comprimento: num(get("comprimento")),
        caracteristica: get("caracteristica"),
      };
    })
    .filter((l) => l.produto !== "");
}

// ---------- Lista de material, previsão e lista de compras (migration 0048) ----------
/** Who builds the material list of a proposta/pedido item (database: estoque.pode_listar_material). */
export const canListarMaterial = (user: WithFuncoes) =>
  tem(user, "gestor", "direcao", "estoque", "projetos_especiais");

interface ItemPrevisao {
  codigo: string;
  nome: string;
  unidade: string;
  fornecedor: string | null;
  ultimoValor: number | null;
  ultimoLote: string | null;
  saldo: number;
  reservado: number;
  falta: number;
  faltaComMinimo: number;
}

/** What to buy: falta (or falta + estoque mínimo) above zero. */
export const quantoComprar = (p: ItemPrevisao, comMinimo: boolean) =>
  comMinimo ? p.faltaComMinimo : p.falta;

/**
 * Rows of the downloadable shopping list (Material | Fornecedor | Último valor pago | Lote, plus
 * the quantities), only the products missing something, ordered by code. The price column is
 * left empty when the person can't see costs.
 */
export function linhasListaCompras(previsao: ItemPrevisao[], comMinimo: boolean) {
  return previsao
    .filter((p) => quantoComprar(p, comMinimo) > 0)
    .sort((a, b) => a.codigo.localeCompare(b.codigo))
    .map((p) => ({
      material: p.nome,
      codigo: p.codigo,
      fornecedor: p.fornecedor ?? "",
      ultimo_valor_pago: p.ultimoValor === null ? "" : String(p.ultimoValor),
      lote: p.ultimoLote ?? "",
      comprar: String(quantoComprar(p, comMinimo)),
      unidade: p.unidade,
      saldo: String(p.saldo),
      reservado: String(p.reservado),
    }));
}

// ---------- Registro de alterações e preço desatualizado (0053) ----------
export const CAMPOS_ALTERACAO = {
  criado: "Produto criado",
  excluido: "Produto excluído",
  nome: "Nome",
  unidade: "Unidade",
  estoque_minimo: "Estoque mínimo",
  fornecedor: "Fornecedor",
  observacao: "Observação",
  ativo: "Situação",
  preco_referencia: "Preço de referência",
  valor_pago: "Valor pago",
  largura: "Largura (m)",
  comprimento: "Comprimento (m)",
  caracteristica: "Característica",
  categoria: "Categoria",
} as const;
export type CampoAlteracao = keyof typeof CAMPOS_ALTERACAO;

export const campoDePreco = (campo: CampoAlteracao) =>
  campo === "preco_referencia" || campo === "valor_pago";

/** A logged value as shown on screen: prices in R$, quantities without trailing zeros, "—" empty. */
export function formatValorAlteracao(campo: CampoAlteracao, valor: string | null): string {
  if (valor === null || valor === "") return "—";
  if (campo === "categoria") return nomeCategoria(valor);
  if (campoDePreco(campo) || ["estoque_minimo", "largura", "comprimento"].includes(campo)) {
    const n = Number(valor);
    if (Number.isFinite(n)) return campoDePreco(campo) ? formatCusto(n) : formatQtd(n);
  }
  return valor;
}

/** Price change in percent (null when either side is missing or the old price is zero). */
export function variacaoPreco(anterior: string | null, novo: string | null): number | null {
  const a = anterior === null ? NaN : Number(anterior);
  const b = novo === null ? NaN : Number(novo);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === 0) return null;
  return ((b - a) / a) * 100;
}

/** "YYYY-MM-DD" one calendar month before `hoje` (31/03 → 28 or 29/02). */
export function umMesAntes(hoje: string): string {
  const [y = 0, m = 1, d = 1] = hoje.split("-").map(Number);
  const ano = m === 1 ? y - 1 : y;
  const mes = m === 1 ? 12 : m - 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

/**
 * Active products whose price was last updated more than one month ago (oldest first), and the
 * ones that never had a price. "Updated" = last Entrada with a value or the reference price.
 */
export function precosDesatualizados<
  T extends { ativo: boolean; precoAtualizadoEm: string | null; codigo: string },
>(produtos: T[], hoje: string): { vencidos: T[]; semPreco: T[] } {
  const limite = umMesAntes(hoje);
  const ativos = produtos.filter((p) => p.ativo);
  return {
    vencidos: ativos
      .filter((p) => p.precoAtualizadoEm !== null && p.precoAtualizadoEm < limite)
      .sort(
        (a, b) =>
          (a.precoAtualizadoEm ?? "").localeCompare(b.precoAtualizadoEm ?? "") ||
          a.codigo.localeCompare(b.codigo),
      ),
    semPreco: ativos
      .filter((p) => p.precoAtualizadoEm === null)
      .sort((a, b) => a.codigo.localeCompare(b.codigo)),
  };
}

// ---------- Falta de material por ordem (estoque → PCP) ----------
/** One open need of a product (a row of estoque.v_demanda) with the date its service is due. */
export interface NecessidadeMaterial {
  ordemId: string | null;
  ordemNumero: number | null;
  vendaNumero: number | null;
  produtoId: string;
  codigo: string;
  produto: string;
  unidade: string;
  pendente: number;
  /** Due date of the ordem (null: no date, or no ordem yet). */
  dataPrevista: string | null;
}

export interface FaltaDaOrdem {
  produtoId: string;
  codigo: string;
  produto: string;
  unidade: string;
  /** What this ordem still needs of the product. */
  pendente: number;
  /** The part the balance doesn't cover after the services due earlier. */
  falta: number;
  /** Part of the falta already bought and not received yet (Compras, 0059). */
  aCaminho: number;
  /** Earliest promised date of those purchases (null: no date or nothing bought). */
  chegaEm: string | null;
  /** Due date and number of the ordem (to sort and to show). */
  dataPrevista: string | null;
  ordemNumero: number | null;
}

/** What was bought and hasn't arrived yet, per product (view estoque.v_compras_a_caminho). */
export interface CompraACaminho {
  quantidade: number;
  chegaEm: string | null;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Part of a shortage nobody bought yet. */
export const faltaSemCompra = (f: Pick<FaltaDaOrdem, "falta" | "aCaminho">) =>
  r3(Math.max(0, f.falta - f.aCaminho));

/**
 * Splits each product's balance among the services that need it, first come first served by due
 * date: ordens with a date (earliest first), then ordens without one, then approved propostas and
 * pedidos without an ordem; ties by ordem/venda number. Returns, per ordem, the products the
 * balance doesn't cover. A negative balance counts as zero. Purchases on the way (aCaminho) then
 * cover the shortages in the same order: the falta stays, with the part already bought.
 */

export function faltasPorOrdem(
  necessidades: readonly NecessidadeMaterial[],
  saldoPorProduto: ReadonlyMap<string, number>,
  aCaminhoPorProduto: ReadonlyMap<string, CompraACaminho> = new Map(),
): Map<string, FaltaDaOrdem[]> {
  const grupo = (n: NecessidadeMaterial) => (n.ordemId ? (n.dataPrevista ? 0 : 1) : 2);
  const ordenadas = [...necessidades]
    .filter((n) => n.pendente > 0)
    .sort(
      (a, b) =>
        grupo(a) - grupo(b) ||
        (a.dataPrevista ?? "").localeCompare(b.dataPrevista ?? "") ||
        (a.ordemNumero ?? Infinity) - (b.ordemNumero ?? Infinity) ||
        (a.vendaNumero ?? Infinity) - (b.vendaNumero ?? Infinity),
    );
  const restante = new Map<string, number>();
  const comprado = new Map<string, number>();
  const resultado = new Map<string, FaltaDaOrdem[]>();
  for (const n of ordenadas) {
    const tem = restante.get(n.produtoId) ?? Math.max(0, saldoPorProduto.get(n.produtoId) ?? 0);
    const usa = Math.min(tem, n.pendente);
    restante.set(n.produtoId, tem - usa);
    const falta = r3(n.pendente - usa);
    if (falta <= 0) continue;
    // Purchases on the way cover the shortages in the same order as the balance.
    const caminho = aCaminhoPorProduto.get(n.produtoId);
    const temComprado = comprado.get(n.produtoId) ?? Math.max(0, caminho?.quantidade ?? 0);
    const cobre = Math.min(temComprado, falta);
    comprado.set(n.produtoId, temComprado - cobre);
    if (!n.ordemId) continue;
    resultado.set(n.ordemId, [
      ...(resultado.get(n.ordemId) ?? []),
      {
        produtoId: n.produtoId,
        codigo: n.codigo,
        produto: n.produto,
        unidade: n.unidade,
        pendente: r3(n.pendente),
        falta,
        aCaminho: r3(cobre),
        chegaEm: cobre > 0 ? (caminho?.chegaEm ?? null) : null,
        dataPrevista: n.dataPrevista,
        ordemNumero: n.ordemNumero,
      },
    ]);
  }
  return resultado;
}
