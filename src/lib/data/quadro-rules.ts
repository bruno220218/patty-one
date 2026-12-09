/**
 * Quadro da semana (Programação): teams × days with the programmed services, and the deadline
 * label of the orders still to programme. Pure functions, tested in quadro-rules.test.ts.
 */
import { adicionarDias, inicioDaSemana } from "./planejamento-rules";

type ServicoQuadro = {
  data: string;
  setor: string;
  equipeId: string | null;
  equipeNome: string;
  horaInicio: string | null;
  posicao: number;
};
type EquipeQuadro = { id: string; nome: string; setor: string; ativo: boolean };

export type LinhaQuadro<S> = {
  /** Team id, or "" for the services without a team. */
  equipeId: string;
  titulo: string;
  setor: string;
  dias: Record<string, S[]>;
  total: number;
};

/** Monday to Saturday of the week of `data`; Sunday only when something is on it. */
export function diasDoQuadro(data: string, servicos: { data: string }[] = []): string[] {
  const inicio = inicioDaSemana(data);
  const dias = Array.from({ length: 7 }, (_, i) => adicionarDias(inicio, i));
  const domingo = dias[6]!;
  return servicos.some((s) => s.data === domingo) ? dias : dias.slice(0, 6);
}

const porHorario = (a: ServicoQuadro, b: ServicoQuadro) =>
  (a.horaInicio ?? "99").localeCompare(b.horaInicio ?? "99") || a.posicao - b.posicao;

/**
 * One row per team of the sector (active ones, plus any other team that has a service in the
 * week) and a last "Sem equipe" row when some service has no team. Empty `setor` = every sector.
 */
export function montarQuadro<S extends ServicoQuadro>(
  servicos: readonly S[],
  equipes: readonly EquipeQuadro[],
  dias: readonly string[],
  setor: string,
  /** Always include the "Sem equipe" row (an empty one is still a place to drop/add). */
  comSemEquipe = false,
): LinhaQuadro<S>[] {
  const naSemana = servicos.filter((s) => dias.includes(s.data) && (!setor || s.setor === setor));
  const linhas = new Map<string, LinhaQuadro<S>>();
  const vazia = (equipeId: string, titulo: string, set: string): LinhaQuadro<S> => ({
    equipeId,
    titulo,
    setor: set,
    dias: Object.fromEntries(dias.map((d) => [d, [] as S[]])),
    total: 0,
  });
  for (const e of equipes) {
    if (e.ativo && (!setor || e.setor === setor)) linhas.set(e.id, vazia(e.id, e.nome, e.setor));
  }
  if (comSemEquipe) linhas.set("", vazia("", "Sem equipe", ""));
  for (const s of naSemana) {
    const chave = s.equipeId ?? "";
    if (!linhas.has(chave)) {
      const eq = equipes.find((e) => e.id === chave);
      linhas.set(
        chave,
        chave
          ? vazia(chave, eq?.nome ?? (s.equipeNome || "Equipe"), eq?.setor ?? s.setor)
          : vazia("", "Sem equipe", ""),
      );
    }
    const linha = linhas.get(chave)!;
    linha.dias[s.data]!.push(s);
    linha.total++;
  }
  for (const l of linhas.values()) for (const d of dias) l.dias[d]!.sort(porHorario);
  return [...linhas.values()].sort(
    (a, b) =>
      Number(a.equipeId === "") - Number(b.equipeId === "") ||
      a.setor.localeCompare(b.setor, "pt-BR") ||
      a.titulo.localeCompare(b.titulo, "pt-BR"),
  );
}

export type PrazoOrdem = { tom: "perigo" | "aviso" | "neutro"; texto: string };

/** Deadline label of an order to programme: late, due soon or just the date. */
export function prazoDaOrdem(dataPrevista: string | null, hoje: string): PrazoOrdem {
  if (!dataPrevista) return { tom: "neutro", texto: "Sem prazo" };
  const dias = Math.round(
    (Date.parse(`${dataPrevista}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000,
  );
  const [, m, d] = dataPrevista.split("-");
  if (dias < 0)
    return { tom: "perigo", texto: `Atrasada ${-dias} ${dias === -1 ? "dia" : "dias"}` };
  if (dias === 0) return { tom: "aviso", texto: "Prazo hoje" };
  if (dias <= 2)
    return { tom: "aviso", texto: dias === 1 ? "Prazo amanhã" : `Prazo em ${dias} dias` };
  return { tom: "neutro", texto: `Prazo ${d}/${m}` };
}

/** "seg 07/12" */
export function rotuloDiaQuadro(iso: string): string {
  const nomes = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const dia = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return `${nomes[dia]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

type OrdemParaProgramar = {
  id: string;
  numero: number;
  descricao: string;
  dataPrevista: string | null;
  clienteNome: string;
  servicoNome: string;
  localInstalacao: string;
};
type LiberacaoParaProgramar = {
  id: string;
  numero: number;
  cliente: string;
  endereco: string;
  dataEntrega: string | null;
  servicos: string;
};

export type ItemAProgramar<O, L> = {
  /** "ordem:<id>" or "liberacao:<id>". */
  chave: string;
  rotulo: string;
  titulo: string;
  detalhe: string;
  local: string;
  prazo: string | null;
} & ({ tipo: "ordem"; ordem: O } | { tipo: "liberacao"; liberacao: L });

/** Orders and approved liberações still to programme, by deadline (none last). */
export function itensAProgramar<O extends OrdemParaProgramar, L extends LiberacaoParaProgramar>(
  ordens: readonly O[],
  liberacoes: readonly L[],
): ItemAProgramar<O, L>[] {
  const itens: ItemAProgramar<O, L>[] = [
    ...ordens.map((o) => ({
      chave: `ordem:${o.id}`,
      rotulo: `OP ${o.numero}`,
      titulo: o.clienteNome || o.descricao,
      detalhe: o.servicoNome || o.descricao,
      local: o.localInstalacao,
      prazo: o.dataPrevista,
      tipo: "ordem" as const,
      ordem: o,
    })),
    ...liberacoes.map((l) => ({
      chave: `liberacao:${l.id}`,
      rotulo: `Lib. ${l.numero}`,
      titulo: l.cliente || `Liberação nº ${l.numero}`,
      detalhe: l.servicos,
      local: l.endereco,
      prazo: l.dataEntrega,
      tipo: "liberacao" as const,
      liberacao: l,
    })),
  ];
  return itens.sort(
    (a, b) =>
      (a.prazo ?? "9999").localeCompare(b.prazo ?? "9999") ||
      a.rotulo.localeCompare(b.rotulo, "pt-BR", { numeric: true }),
  );
}

/** Drop target ids: "dia|<date>" (pipeline column) or "celula|<date>|<team id>" (team grid). */
export function lerAlvo(alvo: string): { data: string; equipeId: string | null } | null {
  const [tipo, data, equipeId] = alvo.split("|");
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
  if (tipo === "dia") return { data, equipeId: null };
  if (tipo === "celula") return { data, equipeId: equipeId ?? "" };
  return null;
}

export type GrupoDoLink = {
  /** "equipe:<id>" or "lider:<id>". */
  chave: string;
  equipeId?: string;
  liderId?: string;
  titulo: string;
  setor: string;
  qtd: number;
};

/**
 * Who gets a link on a day: each team with services that day, and each leader programmed
 * without a team. Services with neither are counted apart (nobody to send them to).
 */
export function gruposDoLink(
  servicos: {
    data: string;
    setor: string;
    equipeId: string | null;
    equipeNome: string;
    liderId: string | null;
    liderNome: string;
  }[],
  data: string,
): { grupos: GrupoDoLink[]; semEquipe: number } {
  const grupos = new Map<string, GrupoDoLink>();
  let semEquipe = 0;
  for (const s of servicos) {
    if (s.data !== data) continue;
    const chave = s.equipeId ? `equipe:${s.equipeId}` : s.liderId ? `lider:${s.liderId}` : "";
    if (!chave) {
      semEquipe++;
      continue;
    }
    const g = grupos.get(chave);
    if (g) {
      g.qtd++;
      continue;
    }
    grupos.set(chave, {
      chave,
      ...(s.equipeId ? { equipeId: s.equipeId } : { liderId: s.liderId! }),
      titulo: s.equipeId ? s.equipeNome || "Equipe" : s.liderNome || "Líder",
      setor: s.setor,
      qtd: 1,
    });
  }
  return {
    grupos: [...grupos.values()].sort(
      (a, b) => a.setor.localeCompare(b.setor) || a.titulo.localeCompare(b.titulo),
    ),
    semEquipe,
  };
}

type ServicoParaAviso = {
  id: string;
  data: string;
  status: string;
  equipeId: string | null;
  liderId: string | null;
};

export type AvisoProgramacao<S, I> = {
  id:
    | "sem_baixa"
    | "pendentes"
    | "depois_do_prazo"
    | "sem_equipe"
    | "vencido_sem_data"
    | "vencendo_sem_data";
  tom: "perigo" | "aviso";
  titulo: string;
  detalhe: string;
  servicos: S[];
  itens: I[];
};

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);
const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);

/**
 * What needs the PCP's attention: past services still without baixa, services not done or
 * waiting for a team (they need a new date), services programmed
 * after the client's deadline (`prazos`: service id → order/liberação deadline), upcoming
 * services with no team, and orders/liberações with no date whose deadline passed or is
 * within 2 days. Only non-empty notices, worst first.
 */
export function avisosDaProgramacao<S extends ServicoParaAviso, I extends { prazo: string | null }>(
  entrada: {
    itens: readonly S[];
    semBaixa: readonly S[];
    /** "Não realizado" / "Aguardando equipe", any day. */
    pendencias: readonly S[];
    aProgramar: readonly I[];
    prazos: Readonly<Record<string, string>>;
  },
  hoje: string,
): AvisoProgramacao<S, I>[] {
  const abertos = (s: S) => s.status !== "Concluído" && s.status !== "Não realizado";
  const futuros = entrada.itens.filter((s) => s.data >= hoje && abertos(s));
  const semBaixa = [...entrada.semBaixa].sort((a, b) => a.data.localeCompare(b.data));
  const pendentes = [...entrada.pendencias].sort((a, b) => a.data.localeCompare(b.data));
  const depois = futuros.filter((s) => {
    const p = entrada.prazos[s.id];
    return p !== undefined && p < s.data;
  });
  const semEquipe = futuros.filter((s) => !s.equipeId && !s.liderId);
  const vencidos = entrada.aProgramar.filter((i) => i.prazo !== null && i.prazo < hoje);
  const vencendo = entrada.aProgramar.filter(
    (i) => i.prazo !== null && i.prazo >= hoje && diasEntre(hoje, i.prazo) <= 2,
  );
  const avisos: AvisoProgramacao<S, I>[] = [
    {
      id: "sem_baixa",
      tom: "perigo",
      titulo: `${semBaixa.length} ${plural(semBaixa.length, "serviço sem baixa", "serviços sem baixa")}`,
      detalhe: "Dias que já passaram e o serviço ainda está Programado ou Em andamento.",
      servicos: semBaixa,
      itens: [],
    },
    {
      id: "pendentes",
      tom: "perigo",
      titulo: `${pendentes.length} ${plural(pendentes.length, "serviço não realizado ou aguardando equipe", "serviços não realizados ou aguardando equipe")}`,
      detalhe: "Precisam de nova data. Toque no serviço e use Reagendar.",
      servicos: pendentes,
      itens: [],
    },
    {
      id: "depois_do_prazo",
      tom: "perigo",
      titulo: `${depois.length} ${plural(depois.length, "serviço marcado", "serviços marcados")} depois do prazo do cliente`,
      detalhe: "A data programada passa da entrega prevista na ordem ou na liberação.",
      servicos: depois,
      itens: [],
    },
    {
      id: "vencido_sem_data",
      tom: "perigo",
      titulo: `${vencidos.length} ${plural(vencidos.length, "pedido", "pedidos")} com prazo vencido e sem data`,
      detalhe: "Ordens e liberações aprovadas que passaram da entrega e não foram programadas.",
      servicos: [],
      itens: vencidos,
    },
    {
      id: "vencendo_sem_data",
      tom: "aviso",
      titulo: `${vencendo.length} ${plural(vencendo.length, "pedido vence", "pedidos vencem")} em até 2 dias sem data`,
      detalhe: "Programe logo para não estourar o prazo do cliente.",
      servicos: [],
      itens: vencendo,
    },
    {
      id: "sem_equipe",
      tom: "aviso",
      titulo: `${semEquipe.length} ${plural(semEquipe.length, "serviço", "serviços")} sem equipe`,
      detalhe: "Serviços de hoje em diante sem equipe e sem líder: ninguém recebe o link.",
      servicos: semEquipe,
      itens: [],
    },
  ];
  return avisos.filter((a) => a.servicos.length + a.itens.length > 0);
}

/* ---------- Filtros da Programação (como os da tela de Projetos) ---------- */

export type PrazoFiltro = "todos" | "atrasados" | "7dias" | "30dias" | "sem_prazo";
/** Interna = oficina (todos os setores menos o Externo); externa = setor Externa. */
export type TipoProgramacao = "todas" | "interna" | "externa";

export type FiltrosProgramacao = {
  /** Cliente, serviço, local, equipe, líder ou nº da OP/liberação. */
  busca: string;
  prazo: PrazoFiltro;
  /** Situação do serviço; "" = todas. */
  situacao: string;
  tipo: TipoProgramacao;
};

export const FILTROS_PROGRAMACAO_PADRAO: FiltrosProgramacao = {
  busca: "",
  prazo: "todos",
  situacao: "",
  tipo: "todas",
};

export const PRAZO_FILTROS: PrazoFiltro[] = ["todos", "atrasados", "7dias", "30dias", "sem_prazo"];

const dobrar = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** Setor externo (instalação/colagem na rua): o nome do setor começa com "Extern". */
export function setorExterno(setor: string): boolean {
  return dobrar(setor).startsWith("extern");
}

export function temFiltroProgramacao(f: FiltrosProgramacao): boolean {
  return f.busca.trim() !== "" || f.prazo !== "todos" || f.situacao !== "" || f.tipo !== "todas";
}

function passaPrazo(prazo: string | null, filtro: PrazoFiltro, hoje: string, feito: boolean) {
  if (filtro === "todos") return true;
  if (filtro === "sem_prazo") return prazo === null;
  if (prazo === null) return false;
  const dias = Math.round(
    (Date.parse(`${prazo}T00:00:00Z`) - Date.parse(`${hoje}T00:00:00Z`)) / 86_400_000,
  );
  if (filtro === "atrasados") return dias < 0 && !feito;
  if (filtro === "7dias") return dias >= 0 && dias <= 7;
  return dias >= 0 && dias <= 30;
}

type ServicoFiltravel = {
  id: string;
  setor: string;
  cliente: string;
  servico: string;
  local: string;
  equipeNome: string;
  liderNome: string;
  ordemNumero: number | null;
  /** Optional: a service programmed from a liberação is found by "Lib 19" or "19". */
  liberacaoNumero?: number | null;
  status: string;
};

/**
 * Serviços programados que passam nos filtros. `prazos` = prazo do cliente por serviço
 * (data prevista da ordem, senão data de entrega da liberação).
 */
export function filtrarServicosProgramacao<S extends ServicoFiltravel>(
  servicos: readonly S[],
  f: FiltrosProgramacao,
  prazos: Readonly<Record<string, string>>,
  hoje: string,
): S[] {
  const q = dobrar(f.busca);
  return servicos.filter(
    (s) =>
      (f.tipo === "todas" || setorExterno(s.setor) === (f.tipo === "externa")) &&
      (!f.situacao || s.status === f.situacao) &&
      passaPrazo(prazos[s.id] ?? null, f.prazo, hoje, s.status === "Concluído") &&
      (!q ||
        [
          s.cliente,
          s.servico,
          s.local,
          s.equipeNome,
          s.liderNome,
          s.ordemNumero ? `OP ${s.ordemNumero}` : "",
          s.liberacaoNumero
            ? `Lib ${s.liberacaoNumero} Lib. ${s.liberacaoNumero} Liberação ${s.liberacaoNumero}`
            : "",
        ].some((t) => dobrar(t).includes(q))),
  );
}

/**
 * Ordens e liberações a programar que passam nos filtros. Ainda não têm setor: são externas
 * quando têm local de instalação. A situação não se aplica a elas (filtrar por situação as esconde).
 */
export function filtrarItensAProgramar<
  I extends {
    rotulo: string;
    titulo: string;
    detalhe: string;
    local: string;
    prazo: string | null;
  },
>(itens: readonly I[], f: FiltrosProgramacao, hoje: string): I[] {
  if (f.situacao) return [];
  const q = dobrar(f.busca);
  return itens.filter(
    (i) =>
      (f.tipo === "todas" || (i.local.trim() !== "") === (f.tipo === "externa")) &&
      passaPrazo(i.prazo, f.prazo, hoje, false) &&
      (!q || [i.rotulo, i.titulo, i.detalhe, i.local].some((t) => dobrar(t).includes(q))),
  );
}

/** Equipes que aparecem no quadro com o filtro interna/externa. */
export function equipesDoTipo<E extends { setor: string }>(
  equipes: readonly E[],
  tipo: TipoProgramacao,
): E[] {
  return tipo === "todas"
    ? [...equipes]
    : equipes.filter((e) => setorExterno(e.setor) === (tipo === "externa"));
}

// ---------- Pessoal do dia ----------

type ServicoComPessoas = {
  data: string;
  status: string;
  equipeNome: string;
  cliente: string;
  servico: string;
  liderId: string | null;
  ajudantes: { id: string }[];
};

export type PessoaEscalada<C> = {
  colaborador: C;
  /** Where the person is that day: team name, or the client/service when there's no team. */
  onde: string[];
};

export type PessoalDoDia<C> = { escalados: PessoaEscalada<C>[]; disponiveis: C[] };

/**
 * Who is already on a service on `data` (líder or ajudante) and who is still free.
 * "Não realizado" services don't hold anyone: the system copies them to a new day. People outside
 * the programação's processos (`naProgramacao` false) are never listed as free.
 */
export function pessoalDoDia<
  C extends { id: string; nome: string; ativo: boolean; naProgramacao?: boolean },
>(servicos: ServicoComPessoas[], colaboradores: C[], data: string): PessoalDoDia<C> {
  const onde = new Map<string, string[]>();
  for (const s of servicos) {
    if (s.data !== data || s.status === "Não realizado") continue;
    const rotulo = s.equipeNome || s.cliente || s.servico || "Serviço";
    for (const id of [s.liderId, ...s.ajudantes.map((a) => a.id)]) {
      if (!id) continue;
      const lista = onde.get(id) ?? [];
      if (!lista.includes(rotulo)) lista.push(rotulo);
      onde.set(id, lista);
    }
  }
  const ativos = colaboradores
    .filter((c) => c.ativo)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    escalados: ativos
      .filter((c) => onde.has(c.id))
      .map((c) => ({ colaborador: c, onde: onde.get(c.id)! })),
    // Free = active, not on a service and in a processo that entra na programação.
    disponiveis: ativos.filter((c) => !onde.has(c.id) && c.naProgramacao !== false),
  };
}

/**
 * First name plus the surname initial when someone else in `todos` (default: the same list)
 * shares the first name.
 */
export function nomesCurtos(nomes: string[], todos: string[] = nomes): string[] {
  const partes = (n: string) => n.trim().split(/\s+/);
  return nomes.map((n) => {
    const [p = "", resto] = partes(n);
    const repetido = todos.filter((o) => partes(o)[0] === p && o.trim() !== n.trim()).length > 0;
    return repetido && resto ? `${p} ${resto[0]}.` : p;
  });
}

// ---------- Processos dos colaboradores ----------

/**
 * Whether a person shows up for the Programação de serviços: at least one of their processos
 * "entra na programação". A person without processo doesn't show; before migration 0073 (no
 * processo list at all) everyone does.
 */
export function entraNaProgramacao(
  processosDoColaborador: string[],
  processos: { id: string; programacao: boolean }[],
): boolean {
  if (processos.length === 0) return true;
  return processosDoColaborador.some((id) => processos.find((p) => p.id === id)?.programacao);
}
