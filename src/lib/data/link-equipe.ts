import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { dbError } from "./db-errors";

// The functions are newer than the generated database types.
const db = supabase as unknown as SupabaseClient;

export type StatusLink = "Em andamento" | "Concluído" | "Não realizado";

export interface ServicoDoLink {
  id: string;
  setor: string;
  cliente: string;
  produto: string;
  servico: string;
  detalhamento: string;
  local: string;
  quantidade: number | null;
  horaInicio: string | null;
  horaFim: string | null;
  status: string;
  observacao: string;
  lider: string;
  ajudantes: string[];
  veiculo: string;
  ponto: {
    codigo: string | null;
    nome: string;
    latitude: number | null;
    longitude: number | null;
    endereco: string;
  } | null;
  fotos: { url: string; nome: string }[];
}

export interface ProgramacaoDoLink {
  data: string;
  titulo: string;
  expiraEm: string;
  servicos: ServicoDoLink[];
}

interface ServicoDb {
  id: string;
  setor: string;
  cliente: string;
  produto: string;
  servico: string;
  detalhamento: string;
  local: string;
  quantidade: number | null;
  hora_inicio: string | null;
  hora_fim: string | null;
  status: string;
  observacao: string;
  lider: string;
  ajudantes: string[];
  veiculo: string;
  ponto: ServicoDoLink["ponto"];
  fotos: { url: string; nome: string }[];
}

/** Maps link to the place: the point's coordinates, else its address, else the service's place. */
export function linkDoMapa(s: Pick<ServicoDoLink, "ponto" | "local" | "cliente">): string | null {
  const p = s.ponto;
  if (p?.latitude != null && p.longitude != null) {
    return `https://www.google.com/maps/search/?api=1&query=${p.latitude},${p.longitude}`;
  }
  const endereco = (p?.endereco || s.local).trim();
  if (!endereco) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(endereco)}`;
}

/** Text of the WhatsApp message that sends the day's link to a team. */
export function mensagemDoLink(titulo: string, dataBr: string, url: string, qtd: number): string {
  const servicos = qtd === 1 ? "1 serviço" : `${qtd} serviços`;
  return `Programação de ${dataBr} — ${titulo} (${servicos}).\nAbra o link, marque o andamento e mande as fotos:\n${url}`;
}

export const linkEquipeRepository = {
  /** Link (token) for a team or a leader without a team on a day; reuses one still valid. */
  async criar(data: string, alvo: { equipeId?: string; liderId?: string }): Promise<string> {
    const { data: token, error } = await db.rpc("criar_link_programacao", {
      _data: data,
      _equipe: alvo.equipeId ?? null,
      _lider: alvo.equipeId ? null : (alvo.liderId ?? null),
    });
    if (error) {
      if (error.code === "PGRST202" || error.code === "42883") {
        throw new Error("Falta rodar o SQL 0064 (link da equipe) no Supabase.");
      }
      throw dbError(error);
    }
    return String(token);
  },

  async ver(token: string): Promise<ProgramacaoDoLink> {
    const { data, error } = await db.rpc("link_programacao_ver", { _token: token });
    if (error) throw dbError(error);
    const r = data as { data: string; titulo: string; expira_em: string; servicos: ServicoDb[] };
    return {
      data: r.data,
      titulo: r.titulo,
      expiraEm: r.expira_em,
      servicos: (r.servicos ?? []).map((s) => ({
        id: s.id,
        setor: s.setor,
        cliente: s.cliente,
        produto: s.produto,
        servico: s.servico,
        detalhamento: s.detalhamento,
        local: s.local,
        quantidade: s.quantidade,
        horaInicio: s.hora_inicio,
        horaFim: s.hora_fim,
        status: s.status,
        observacao: s.observacao,
        lider: s.lider,
        ajudantes: s.ajudantes ?? [],
        veiculo: s.veiculo,
        ponto: s.ponto,
        fotos: s.fotos ?? [],
      })),
    };
  },

  async status(token: string, servicoId: string, status: StatusLink, motivo?: string) {
    const { error } = await db.rpc("link_programacao_status", {
      _token: token,
      _servico: servicoId,
      _status: status,
      _motivo: motivo ?? null,
    });
    if (error) throw dbError(error);
  },

  async anexar(
    token: string,
    servicoId: string,
    foto: { url: string; nome: string; driveId: string; tamanho: number },
  ) {
    const { error } = await db.rpc("link_programacao_anexar", {
      _token: token,
      _servico: servicoId,
      _url: foto.url,
      _nome: foto.nome,
      _drive_id: foto.driveId,
      _tamanho: foto.tamanho,
    });
    if (error) throw dbError(error);
  },
};
