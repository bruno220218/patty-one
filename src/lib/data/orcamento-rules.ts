/**
 * Orçamento de Projetos Especiais (migration 0050): the cost composition of a proposta/pedido item
 * and the prices that come out of it, following the Patty spreadsheet ("modelo orçamento"):
 * materiais por seção + serviços + mão de obra (R$/h × horas) + deslocamento (R$/km × km) = custo;
 * preço = custo ÷ fator (venda, com desconto, sem nota); entrada = % do preço de venda.
 * Pure functions, tested in orcamento-rules.test.ts.
 */

export const SECOES_ORCAMENTO = [
  "Painel",
  "Estrutura",
  "Letreiro",
  "Pintura",
  "Iluminação",
  "Outros",
] as const;
export type SecaoOrcamento = (typeof SECOES_ORCAMENTO)[number];

export const GRUPOS_CUSTO = ["Mão de obra", "Deslocamento", "Serviço"] as const;
export type GrupoCusto = (typeof GRUPOS_CUSTO)[number];

export interface OrcamentoConfig {
  fatorVenda: number;
  fatorDesconto: number;
  fatorSemNota: number;
  entradaPct: number;
  /** R$ por litro (0056). */
  precoDiesel: number;
  precoGasolina: number;
  precoEtanol: number;
}

/** Values of the spreadsheet; used until the database answers (or when 0050 isn't applied). */
export const CONFIG_PADRAO: OrcamentoConfig = {
  fatorVenda: 0.55,
  fatorDesconto: 0.59,
  fatorSemNota: 0.62,
  entradaPct: 50,
  precoDiesel: 0,
  precoGasolina: 0,
  precoEtanol: 0,
};

type WithFuncoes = { funcoes: readonly string[] } | null | undefined;
const tem = (user: WithFuncoes, ...funcoes: string[]) =>
  Boolean(user && user.funcoes.some((f) => funcoes.includes(f)));

/** Who changes the factors and the cost catalog (database: RLS of orcamento_config/custos). */
export const canEditarCustosOrcamento = (user: WithFuncoes) => tem(user, "gestor", "direcao");

/** Section shown for a stored value ('' or unknown → "Outros"). */
export const secaoDe = (s: string | null | undefined): SecaoOrcamento =>
  (SECOES_ORCAMENTO as readonly string[]).includes(s ?? "") ? (s as SecaoOrcamento) : "Outros";

export interface LinhaCusto {
  quantidade: number;
  valorUnitario: number | null;
}
export interface LinhaMaterialCusto extends LinhaCusto {
  secao: string;
}
export interface LinhaOutroCusto extends LinhaCusto {
  secao: string;
  grupo: GrupoCusto | null;
}

export interface Composicao {
  porSecao: Record<SecaoOrcamento, number>;
  materiais: number;
  servicos: number;
  maoDeObra: number;
  deslocamento: number;
  custo: number;
  venda: number;
  desconto: number;
  semNota: number;
  entrada: number;
}

const total = (l: LinhaCusto) => l.quantidade * (l.valorUnitario ?? 0);
const div = (a: number, b: number) => (b > 0 ? a / b : 0);
const centavos = (n: number) => Math.round(n * 100) / 100;

/**
 * Totals of an item's composition. Materials and services (lines without grupo or grupo
 * "Serviço") add to their section; mão de obra and deslocamento are separate totals.
 */
export function calcularComposicao(
  materiais: LinhaMaterialCusto[],
  outros: LinhaOutroCusto[],
  config: OrcamentoConfig,
): Composicao {
  const porSecao = Object.fromEntries(SECOES_ORCAMENTO.map((s) => [s, 0])) as Record<
    SecaoOrcamento,
    number
  >;
  let mat = 0,
    serv = 0,
    mod = 0,
    desl = 0;
  for (const m of materiais) {
    const t = total(m);
    mat += t;
    porSecao[secaoDe(m.secao)] += t;
  }
  for (const o of outros) {
    const t = total(o);
    if (o.grupo === "Mão de obra") mod += t;
    else if (o.grupo === "Deslocamento") desl += t;
    else {
      serv += t;
      porSecao[secaoDe(o.secao)] += t;
    }
  }
  const custo = mat + serv + mod + desl;
  const venda = div(custo, config.fatorVenda);
  return {
    porSecao: Object.fromEntries(
      Object.entries(porSecao).map(([k, v]) => [k, centavos(v)]),
    ) as Record<SecaoOrcamento, number>,
    materiais: centavos(mat),
    servicos: centavos(serv),
    maoDeObra: centavos(mod),
    deslocamento: centavos(desl),
    custo: centavos(custo),
    venda: centavos(venda),
    desconto: centavos(div(custo, config.fatorDesconto)),
    semNota: centavos(div(custo, config.fatorSemNota)),
    entrada: centavos((venda * config.entradaPct) / 100),
  };
}

// ---------- Fluxo do orçamento (migration 0051) ----------
/** Briefing → Projetos (em_orcamento) → Gestão (aguardando_aprovacao) → fechado (aprovado) → Comercial. */
export type SituacaoOrcamento = "em_orcamento" | "aguardando_aprovacao" | "devolvido" | "aprovado";

export const NOME_SITUACAO_ORCAMENTO: Record<SituacaoOrcamento, string> = {
  em_orcamento: "Com Projetos",
  devolvido: "Devolvido para Projetos revisar",
  aguardando_aprovacao: "Aguardando a Gestão",
  aprovado: "Fechado pela Gestão",
};

/** Step of the flowchart where the proposta is (0 Projetos, 1 Gestão, 2 Comercial/cliente). */
export const etapaDoOrcamento = (s: SituacaoOrcamento) =>
  s === "aguardando_aprovacao" ? 1 : s === "aprovado" ? 2 : 0;

/** Projetos (and Gestão) send the orçamento to the Gestão. */
export const canEnviarOrcamento = (user: WithFuncoes) =>
  tem(user, "gestor", "direcao", "projetos_especiais");

/** Only Gestão/Direção close (approve price and margin) or return the orçamento. */
export const canDecidirOrcamento = (user: WithFuncoes) => tem(user, "gestor", "direcao");

/** Items, values and composition are locked while the Gestão decides and after it closes. */
export const orcamentoTravado = (s: SituacaoOrcamento | null | undefined) =>
  s === "aguardando_aprovacao" || s === "aprovado";

/**
 * Who edits the proposta's items (database: pode_editar_venda): Comercial/Gestão always,
 * Projetos Especiais while the orçamento is with them.
 */
export const podeEditarItensVenda = (
  user: WithFuncoes,
  podeVender: boolean,
  tipo: string,
  s: SituacaoOrcamento | null | undefined,
) =>
  podeVender ||
  (tem(user, "projetos_especiais") &&
    tipo === "proposta" &&
    (s === "em_orcamento" || s === "devolvido"));

/** Margin over the sale value: (valor − custo) ÷ valor, in %. Null without a value. */
export const margemPct = (custo: number, valor: number) =>
  valor > 0 ? Math.round(((valor - custo) / valor) * 1000) / 10 : null;

// ---------- Orçamento de Projetos Especiais como a planilha (migration 0052) ----------
/** Layers of the sheet, in order. Materials/services first, then mão de obra and deslocamento. */
export const CAMADAS_ORCAMENTO = [
  "Painel",
  "Estrutura",
  "Letreiro",
  "Pintura",
  "Iluminação",
  "Outros",
  "Mão de obra",
  "Deslocamento",
] as const;
export type CamadaOrcamento = (typeof CAMADAS_ORCAMENTO)[number];
export const CAMADAS_MATERIAL: readonly CamadaOrcamento[] = [
  "Painel",
  "Estrutura",
  "Letreiro",
  "Pintura",
  "Iluminação",
  "Outros",
];

const MESES = [
  "JANEIRO",
  "FEVEREIRO",
  "MARÇO",
  "ABRIL",
  "MAIO",
  "JUNHO",
  "JULHO",
  "AGOSTO",
  "SETEMBRO",
  "OUTUBRO",
  "NOVEMBRO",
  "DEZEMBRO",
];
/** "Nº 01 · NOVEMBRO" (the number restarts every month). */
export const rotuloOrcamento = (o: { numero: number; mes: number }) =>
  `Nº ${String(o.numero).padStart(2, "0")} · ${MESES[o.mes - 1] ?? ""}`;

/** Projetos Especiais, Gestão and Direção fill the sheet (database: pode_montar_orcamento). */
export const canMontarOrcamento = (user: WithFuncoes) =>
  tem(user, "gestor", "direcao", "projetos_especiais");

export interface LinhaPlanilha {
  secao: string;
  quantidade: number;
  valorUnitario: number;
}
export interface TotaisPlanilha {
  porCamada: Record<CamadaOrcamento, number>;
  /** "Valor MP": the material layers. */
  materiaPrima: number;
  /** "Valor - MOD": mão de obra + deslocamento. */
  maoDeObra: number;
  custo: number;
  venda: number;
  desconto: number;
  semNota: number;
  entrada: number;
}

/** Same math as the spreadsheet: Somatória = MP + MOD; preço = somatória ÷ fator. */
export function totaisPlanilha(linhas: LinhaPlanilha[], config: OrcamentoConfig): TotaisPlanilha {
  const porCamada = Object.fromEntries(CAMADAS_ORCAMENTO.map((c) => [c, 0])) as Record<
    CamadaOrcamento,
    number
  >;
  for (const l of linhas) {
    const c = (CAMADAS_ORCAMENTO as readonly string[]).includes(l.secao)
      ? (l.secao as CamadaOrcamento)
      : "Outros";
    porCamada[c] += l.quantidade * l.valorUnitario;
  }
  const mp = CAMADAS_MATERIAL.reduce((s, c) => s + porCamada[c], 0);
  const mod = porCamada["Mão de obra"] + porCamada.Deslocamento;
  const custo = mp + mod;
  const venda = div(custo, config.fatorVenda);
  return {
    porCamada: Object.fromEntries(
      Object.entries(porCamada).map(([k, v]) => [k, centavos(v)]),
    ) as Record<CamadaOrcamento, number>,
    materiaPrima: centavos(mp),
    maoDeObra: centavos(mod),
    custo: centavos(custo),
    venda: centavos(venda),
    desconto: centavos(div(custo, config.fatorDesconto)),
    semNota: centavos(div(custo, config.fatorSemNota)),
    entrada: centavos((venda * config.entradaPct) / 100),
  };
}

/** SITUAÇÃO column: what the stock says about a filled material line. */
export function situacaoDaLinha(
  quantidade: number,
  saldo: number | null,
): { tipo: "vazio" | "sem_estoque" | "ok" | "comprar"; falta: number } {
  if (quantidade <= 0) return { tipo: "vazio", falta: 0 };
  if (saldo === null) return { tipo: "sem_estoque", falta: 0 };
  if (saldo >= quantidade) return { tipo: "ok", falta: 0 };
  return { tipo: "comprar", falta: Math.round((quantidade - Math.max(saldo, 0)) * 1000) / 1000 };
}

/** Pill classes per situation (app colors: idle grey, progress yellow, done black/yellow). */
export const CLASSE_SITUACAO_ORCAMENTO: Record<SituacaoOrcamento, string> = {
  em_orcamento: "bg-status-idle text-status-idle-foreground",
  devolvido: "bg-destructive/15 text-destructive",
  aguardando_aprovacao: "bg-status-progress text-status-progress-foreground",
  aprovado: "bg-status-done text-status-done-foreground",
};

// ---------- Combustível do deslocamento (migration 0056) ----------
export const COMBUSTIVEIS = ["Diesel", "Gasolina", "Etanol"] as const;
export type Combustivel = (typeof COMBUSTIVEIS)[number];

/** R$ per liter of the fuel, from the config. */
export const precoCombustivel = (c: OrcamentoConfig, combustivel: string) =>
  combustivel === "Gasolina"
    ? c.precoGasolina
    : combustivel === "Etanol"
      ? c.precoEtanol
      : c.precoDiesel;

/**
 * R$ per km of a vehicle = price of the liter ÷ km/L, 4 decimals (the database does the same in
 * custo_km_veiculo). Null without consumption or price.
 */
export function custoKmVeiculo(
  v: { kmPorLitro: number | null; combustivel: string },
  c: OrcamentoConfig,
): number | null {
  const preco = precoCombustivel(c, v.combustivel);
  if (!v.kmPorLitro || v.kmPorLitro <= 0 || preco <= 0) return null;
  return Math.round((preco / v.kmPorLitro) * 10000) / 10000;
}
