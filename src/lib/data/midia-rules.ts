/**
 * Mídia OOH (vinda do PattyOne): official bi-weekly calendar, occupancy filters and point
 * validation. Pure functions, tested in midia-rules.test.ts.
 */
import type { CurrentUser } from "./types";

export const STATUS_PONTO = ["Ativo", "Inativo", "Em manutenção"] as const;
export type StatusPonto = (typeof STATUS_PONTO)[number];

export type StatusOcupacao = "Livre" | "Reservado" | "Ocupado";
export const TODOS_STATUS_OCUPACAO: StatusOcupacao[] = ["Livre", "Reservado", "Ocupado"];
/** A click on a cell cycles Livre → Reservado → Ocupado → Livre. */
export const PROXIMO_STATUS: Record<StatusOcupacao, StatusOcupacao> = {
  Livre: "Reservado",
  Reservado: "Ocupado",
  Ocupado: "Livre",
};

/** Gestão, Comercial and PCP edit points (database rule: can_editar_midia). */
export function canEditarMidia(user: CurrentUser | null | undefined): boolean {
  return Boolean(user && user.funcoes.some((f) => ["gestor", "comercial", "pcp"].includes(f)));
}

/** Gestão and Comercial reserve/occupy bi-weeks (database rule: can_marcar_ocupacao). */
export function canMarcarOcupacao(user: CurrentUser | null | undefined): boolean {
  return Boolean(user && user.funcoes.some((f) => f === "gestor" || f === "comercial"));
}

// ---------- Calendário ----------

export type PeriodoOficial = {
  ano: number;
  numero: number;
  codigoSige: number;
  inicio: string;
  fim: string;
};

export function bissemanasDoAno(
  ano: number,
  calendario: readonly PeriodoOficial[],
): PeriodoOficial[] {
  return calendario.filter((b) => b.ano === ano).sort((a, b) => a.numero - b.numero);
}

/** The period containing `hojeISO` ("YYYY-MM-DD"); numero 0 when the calendar doesn't cover it. */
export function bissemanaAtual(
  hojeISO: string,
  calendario: readonly PeriodoOficial[],
): { ano: number; numero: number } {
  const p = calendario.find((b) => hojeISO >= b.inicio && hojeISO <= b.fim);
  return p ? { ano: p.ano, numero: p.numero } : { ano: Number(hojeISO.slice(0, 4)), numero: 0 };
}

/** "2026-11-02" → "02/11". */
export const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export const rotuloBissemana = (b: PeriodoOficial) =>
  `B${b.codigoSige} · ${diaMes(b.inicio)}–${diaMes(b.fim)}`;

// ---------- Ocupação ----------

export type OcupacaoLinha = {
  pontoId: string;
  bissemana: number;
  status: string;
  cliente: string | null;
  /** 0065: marked by hand or coming from a sale (then it changes only through the sale). */
  origem?: "manual" | "venda";
  vendaId?: string | null;
  vendaTipo?: "proposta" | "pedido" | null;
  vendaNumero?: number | null;
  /** Other reservations/occupations in the same cell (e.g. two propostas). */
  outras?: number;
};

/** One sale on a registered point (view v_ocupacao_vendas, 0065), one row per bi-week touched. */
export type OcupacaoVenda = {
  itemId: string;
  vendaId: string;
  vendaTipo: "proposta" | "pedido";
  vendaNumero: number | null;
  propostaId: string | null;
  cliente: string;
  pontoId: string;
  ano: number;
  bissemana: number;
  inicio: string;
  fim: string;
  porBissemana: boolean;
  status: "Reservado" | "Ocupado";
};

/** ano*100+número, the way the sale item stores an Outdoor bi-week. */
export const codigoBissemana = (b: { ano: number; numero: number }) => b.ano * 100 + b.numero;

/** "Pedido nº 12" / "Proposta nº 7". */
export const rotuloVenda = (
  tipo: "proposta" | "pedido" | null | undefined,
  numero: number | null | undefined,
) => `${tipo === "pedido" ? "Pedido" : "Proposta"} nº ${numero ?? "—"}`;

/**
 * What other sales and hand marks hold on a point, from the point of view of one sale (its own
 * proposta/pedido pair doesn't count): per bi-week code, the strongest situation and who holds it.
 */
export function ocupacaoParaVenda(
  vendas: readonly OcupacaoVenda[],
  manuais: readonly { ano: number; bissemana: number; status: string; cliente: string | null }[],
  minhas: readonly (string | null | undefined)[],
): Map<number, { status: "Reservado" | "Ocupado"; quem: string[] }> {
  const ignorar = new Set(minhas.filter(Boolean));
  const m = new Map<number, { status: "Reservado" | "Ocupado"; quem: string[] }>();
  const juntar = (codigo: number, status: "Reservado" | "Ocupado", quem: string) => {
    const atual = m.get(codigo);
    m.set(codigo, {
      status: atual?.status === "Ocupado" || status === "Ocupado" ? "Ocupado" : "Reservado",
      quem: [...(atual?.quem ?? []), quem],
    });
  };
  for (const v of vendas) {
    if (ignorar.has(v.vendaId) || (v.propostaId && ignorar.has(v.propostaId))) continue;
    juntar(
      v.ano * 100 + v.bissemana,
      v.status,
      `${rotuloVenda(v.vendaTipo, v.vendaNumero)} · ${v.cliente}`,
    );
  }
  for (const o of manuais) {
    if (o.status !== "Reservado" && o.status !== "Ocupado") continue;
    juntar(
      o.ano * 100 + o.bissemana,
      o.status,
      `Marcado à mão${o.cliente ? ` · ${o.cliente}` : ""}`,
    );
  }
  return m;
}

/** Sales of other clients whose dates cross [inicio, fim] (Front-light, LED, Empena). */
export function conflitosPorData(
  vendas: readonly OcupacaoVenda[],
  inicio: string,
  fim: string,
  minhas: readonly (string | null | undefined)[],
): { status: "Reservado" | "Ocupado"; quem: string; inicio: string; fim: string }[] {
  if (!inicio || !fim) return [];
  const ignorar = new Set(minhas.filter(Boolean));
  const vistos = new Set<string>();
  const r: { status: "Reservado" | "Ocupado"; quem: string; inicio: string; fim: string }[] = [];
  for (const v of vendas) {
    if (ignorar.has(v.vendaId) || (v.propostaId && ignorar.has(v.propostaId))) continue;
    if (v.inicio > fim || v.fim < inicio || vistos.has(v.itemId)) continue;
    vistos.add(v.itemId);
    r.push({
      status: v.status,
      quem: `${rotuloVenda(v.vendaTipo, v.vendaNumero)} · ${v.cliente}`,
      inicio: v.inicio,
      fim: v.fim,
    });
  }
  return r.sort((a, b) =>
    a.status === b.status ? a.inicio.localeCompare(b.inicio) : a.status === "Ocupado" ? -1 : 1,
  );
}
export type MapaOcupacao = Map<string, OcupacaoLinha>;

export const chaveOcupacao = (pontoId: string, bissemana: number) => `${pontoId}:${bissemana}`;

export function criarMapaOcupacao(linhas: readonly OcupacaoLinha[]): MapaOcupacao {
  return new Map(linhas.map((l) => [chaveOcupacao(l.pontoId, l.bissemana), l]));
}

/** No row (or an unknown status) means Livre. */
export function statusDoPonto(
  mapa: MapaOcupacao,
  pontoId: string,
  bissemana: number,
): StatusOcupacao {
  const s = mapa.get(chaveOcupacao(pontoId, bissemana))?.status;
  return s === "Reservado" || s === "Ocupado" ? s : "Livre";
}

/** Points whose situation in the bi-week is one of `statuses`; none chosen = all. */
export function filtrarPorOcupacao<T extends { id: string }>(
  pontos: readonly T[],
  mapa: MapaOcupacao,
  bissemana: number,
  statuses: readonly StatusOcupacao[],
): T[] {
  if (!statuses.length) return [...pontos];
  const q = new Set(statuses);
  return pontos.filter((p) => q.has(statusDoPonto(mapa, p.id, bissemana)));
}

export function contarPorStatus(
  pontos: readonly { id: string }[],
  mapa: MapaOcupacao,
  bissemana: number,
): Record<StatusOcupacao, number> {
  const t: Record<StatusOcupacao, number> = { Livre: 0, Reservado: 0, Ocupado: 0 };
  for (const p of pontos) t[statusDoPonto(mapa, p.id, bissemana)]++;
  return t;
}

export function alternarStatus(
  statuses: readonly StatusOcupacao[],
  s: StatusOcupacao,
): StatusOcupacao[] {
  return statuses.includes(s) ? statuses.filter((x) => x !== s) : [...statuses, s];
}

// ---------- Ponto ----------

/** Accepts "-23,5505" or "-23.5505"; null when empty; "invalido" when out of range. */
export function parseCoord(valor: string, tipo: "lat" | "lng"): number | null | "invalido" {
  const t = valor.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  const max = tipo === "lat" ? 90 : 180;
  if (!Number.isFinite(n) || Math.abs(n) > max) return "invalido";
  return Math.round(n * 1e6) / 1e6;
}

/** "3,5" → 3.5; empty → null; "invalido" when not a positive number. */
export function parseMedida(valor: string): number | null | "invalido" {
  const t = valor.trim().replace(/\./g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : "invalido";
}

export type PontoForm = {
  codigo: string;
  nome: string;
  tipoId: string;
  endereco: string;
  bairro: string;
  cidade: string;
  estado: string;
  referencia: string;
  latitude: string;
  longitude: string;
  faces: string;
  largura: string;
  altura: string;
  iluminado: boolean;
  status: StatusPonto;
  observacao: string;
  proprietario: string;
  tamanhoImpressao: string;
  estrutura: string;
};

/** First problem that blocks saving, or null. */
export function validarPonto(f: PontoForm): string | null {
  if (!f.nome.trim()) return "Informe o nome do ponto.";
  if (!f.tipoId) return "Escolha o tipo de mídia.";
  const lat = parseCoord(f.latitude, "lat");
  const lng = parseCoord(f.longitude, "lng");
  if (lat === "invalido" || lng === "invalido") return "Coordenadas inválidas.";
  if ((lat === null) !== (lng === null)) return "Informe latitude e longitude juntas.";
  if (!/^\d+$/.test(f.faces.trim()) || Number(f.faces) < 1) return "Faces deve ser 1 ou mais.";
  if (parseMedida(f.largura) === "invalido" || parseMedida(f.altura) === "invalido")
    return "Largura e altura precisam ser números maiores que zero.";
  if (f.estado.trim() && !/^[A-Za-z]{2}$/.test(f.estado.trim())) return "UF deve ter 2 letras.";
  return null;
}

/** Google Maps link for a point (opens the app on phones). */
export function linkMapa(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

// ---------- Importação dos pontos do SIGE (planilha de produtos) ----------

export type PontoSige = {
  codigo: string;
  codigo_sige: string;
  id_sige: string;
  tipo: string;
  nome: string;
  endereco: string;
  referencia: string;
  bairro: string;
  cidade: string;
  largura: number | null;
  altura: number | null;
  proprietario: string;
  tamanho_impressao: string;
  estrutura: string;
};

/**
 * SIGE type names → the names already in tipos_midia; others become sentence case keeping
 * acronyms and proper names (`PALAVRAS_TIPO`), the same names migration 0068 gave the old types.
 */
const TIPOS_SIGE: Record<string, string> = {
  OUTDOOR: "Outdoor",
  "FRONT LIGHT": "Front-light",
  EMPENA: "Empena",
  "PAINEL ELETRONICO RGB": "Painel de LED",
  "MIDIA AEROPORTUARIA": "Mídia aeroportuária",
  "PAINEL ELETRONICO": "Painel de LED",
};

const limpar = (s: string | undefined) => (s ?? "").replace(/\u00a0/g, " ").trim();
const chaveCabecalho = (s: string) =>
  limpar(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");

/** Words kept as written inside a sentence-case type name (0068): acronyms and proper names. */
const PALAVRAS_TIPO: Record<string, string> = {
  led: "LED",
  rgb: "RGB",
  iqa: "IQA",
  usiminas: "Usiminas",
  patty: "Patty",
  movel: "Móvel",
};

export function tipoDoSige(tipo: string): string {
  const t = limpar(tipo).toUpperCase();
  if (TIPOS_SIGE[t]) return TIPOS_SIGE[t];
  const minusc = t.toLowerCase().replace(/[a-zà-ú]+/g, (p) => PALAVRAS_TIPO[p] ?? p);
  return minusc.charAt(0).toUpperCase() + minusc.slice(1);
}

/** "9,00 x 3,00 m" → [9, 3]; empty or zero → nulls. */
export function medidasDoSige(lxa: string): [number | null, number | null] {
  const m = /([\d.,]+)\s*x\s*([\d.,]+)/i.exec(limpar(lxa));
  if (!m) return [null, null];
  const num = (s: string) => {
    const n = Number(s.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  return [num(m[1] ?? ""), num(m[2] ?? "")];
}

/**
 * "ENDEREÇO / REFERÊNCIA / BAIRRO / CIDADE" (the reference may itself contain " / ") →
 * its parts; "*** SEM IMAGEM ***" or empty → no address.
 */
export function localDoSige(local: string): {
  endereco: string;
  referencia: string;
  bairro: string;
  cidade: string;
} {
  const l = limpar(local);
  if (!l || l.includes("SEM IMAGEM"))
    return { endereco: "", referencia: "", bairro: "", cidade: "" };
  const partes = l.split(" / ").map((p) => p.trim());
  if (partes.length < 4)
    return { endereco: partes.join(" / "), referencia: "", bairro: "", cidade: "" };
  return {
    endereco: partes[0] ?? "",
    referencia: partes.slice(1, -2).join(" / "),
    bairro: partes[partes.length - 2] ?? "",
    cidade: partes[partes.length - 1] ?? "",
  };
}

/**
 * Rows of the SIGE "produtos" sheet (header: #, Código, #, Tipo, Local, Proprietário, LxA, Tam.,
 * Impressão, Estrutura, Iluminação…) → points to import. The code loses the SIGE "#R" mark (the
 * original stays in codigo_sige). Rows without code or type are skipped; a repeated code keeps
 * the last row.
 */
export function prepararPontosSige(linhas: string[][]): PontoSige[] {
  const cab = (linhas[0] ?? []).map(chaveCabecalho);
  const col = (nome: string) => cab.indexOf(nome);
  const iCodigo = col("codigo");
  const iTipo = col("tipo");
  if (iCodigo < 0 || iTipo < 0) {
    throw new Error(
      "A planilha precisa das colunas Código e Tipo (exportação de produtos do SIGE).",
    );
  }
  const iId = cab.findIndex((c, i) => c === "" && i < iCodigo);
  const iLocal = col("local");
  const iProp = col("proprietario");
  const iLxa = col("lxa");
  const iImp = col("impressao");
  const iEst = col("estrutura");
  const pega = (l: string[], i: number) => (i < 0 ? "" : limpar(l[i]));

  const porCodigo = new Map<string, PontoSige>();
  for (const l of linhas.slice(1)) {
    const codigoSige = pega(l, iCodigo);
    const codigo = codigoSige.replace(/#R$/i, "").trim();
    const tipoSige = pega(l, iTipo);
    if (!codigo || !tipoSige) continue;
    const tipo = tipoDoSige(tipoSige);
    const local = localDoSige(pega(l, iLocal));
    const [largura, altura] = medidasDoSige(pega(l, iLxa));
    const impressao = pega(l, iImp);
    const nome = local.endereco
      ? [local.endereco, local.referencia].filter(Boolean).join(" - ")
      : `${tipo} ${codigo}`;
    porCodigo.set(codigo, {
      codigo,
      codigo_sige: codigoSige,
      id_sige: iId >= 0 ? pega(l, iId) : "",
      tipo,
      nome,
      ...local,
      largura,
      altura,
      proprietario: pega(l, iProp),
      tamanho_impressao: /^(0[.,]00\s*x\s*0[.,]00\s*)?m?$/i.test(impressao) ? "" : impressao,
      estrutura: pega(l, iEst),
    });
  }
  return [...porCodigo.values()];
}
