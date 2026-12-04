import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { dbError } from "./db-errors";
import { estoqueRepository } from "./cloud-estoque";
import { comprasRepository } from "./cloud-compras";
import { orcamentosPERepository } from "./cloud-orcamentos-pe";
import { briefingRepository } from "./cloud-briefings";
import { ciRepository } from "./cloud-cis";
import { paineisRepository } from "./cloud-paineis";
import { midiaRepository } from "./cloud-midia";
import {
  BISSEMANAS_SKILL,
  montarEntradaSkillCompras,
  montarEntradaSkillCriacao,
  montarEntradaSkillMapeamento,
  montarEntradaSkillOrcamentos,
  type OrdemColagemSkill,
} from "./skill-setores";

// Loads the Orquestrador's data for Compras/Estoque, Orçamentos, Mapeamento and Criação, as the
// signed-in person (RLS applies). Each returns null when its tables aren't there yet.
const db = supabase as unknown as SupabaseClient;
type Row = Record<string, unknown>;
const txt = (v: unknown) => (typeof v === "string" ? v : "");
const txtOuNull = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
const numOuNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

export const skillSetoresRepository = {
  async compras(hoje: string) {
    const [produtos, previsao, demanda, sugestoes, pedidos] = await Promise.all([
      estoqueRepository.produtos(),
      estoqueRepository.previsao(),
      estoqueRepository.demanda(),
      comprasRepository.sugestoes(hoje).catch(() => null),
      comprasRepository.pedidos().catch(() => null),
    ]);
    if (!produtos || !previsao) return null;
    return montarEntradaSkillCompras({ hoje, produtos, previsao, demanda, sugestoes, pedidos });
  },

  async orcamentos(hoje: string) {
    const [orcamentos, briefings] = await Promise.all([
      orcamentosPERepository.lista(),
      briefingRepository.list(),
    ]);
    if (!orcamentos) return null;
    return montarEntradaSkillOrcamentos({ hoje, orcamentos, briefings: briefings ?? [] });
  },

  async mapeamento(hoje: string) {
    const [pontos, calendario] = await Promise.all([
      midiaRepository.pontos(),
      midiaRepository.calendario(),
    ]);
    const anos = [
      ...new Set(
        calendario
          .filter((b) => b.fim >= hoje)
          .sort((a, b) => a.inicio.localeCompare(b.inicio))
          .slice(0, BISSEMANAS_SKILL)
          .map((b) => b.ano),
      ),
    ];
    const [ocupacoes, ordens] = await Promise.all([
      Promise.all(
        anos.map(async (ano) => (await midiaRepository.ocupacao(ano)).map((o) => ({ ...o, ano }))),
      ),
      db
        .from("ordens_producao")
        .select(
          "numero, status, data_prevista, ponto_id, bissemana_ano, bissemana_numero, cadastro_id",
        )
        .eq("tipo", "Colagem")
        .not("status", "in", '("Concluída","Cancelada")')
        .order("data_prevista")
        .limit(300),
    ]);
    if (ordens.error) throw dbError(ordens.error);
    const linhas = (ordens.data ?? []) as Row[];
    const cadIds = [...new Set(linhas.map((r) => txt(r["cadastro_id"])).filter(Boolean))];
    const nomes = new Map<string, string>();
    if (cadIds.length) {
      const { data, error } = await db.from("cadastros").select("id, nome").in("id", cadIds);
      if (error) throw dbError(error);
      for (const c of (data ?? []) as Row[]) nomes.set(txt(c["id"]), txt(c["nome"]));
    }
    const ordensColagem: OrdemColagemSkill[] = linhas.map((r) => ({
      numero: Number(r["numero"]),
      status: txt(r["status"]),
      dataPrevista: txtOuNull(r["data_prevista"]),
      pontoId: txtOuNull(r["ponto_id"]),
      bissemanaAno: numOuNull(r["bissemana_ano"]),
      bissemanaNumero: numOuNull(r["bissemana_numero"]),
      cliente: nomes.get(txt(r["cadastro_id"])) ?? null,
    }));
    return montarEntradaSkillMapeamento({
      hoje,
      pontos,
      calendario,
      ocupacao: ocupacoes.flat(),
      ordensColagem,
    });
  },

  async criacao(hoje: string) {
    const [briefings, cis, snapshot] = await Promise.all([
      briefingRepository.list(),
      ciRepository.list(),
      paineisRepository.snapshot(),
    ]);
    if (!briefings && !cis && !snapshot) return null;
    return montarEntradaSkillCriacao({
      hoje,
      briefings: briefings ?? [],
      cis: cis ?? [],
      paineis: snapshot?.paineis ?? [],
      vinhetas: snapshot?.vinhetas ?? [],
    });
  },
};
