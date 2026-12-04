import { describe, expect, it } from "vitest";
import {
  montarEntradaSkillCompras,
  montarEntradaSkillCriacao,
  montarEntradaSkillMapeamento,
  montarEntradaSkillOrcamentos,
} from "./skill-setores";
import type { MaterialItem, PrevisaoEstoque, ProdutoEstoque } from "./cloud-estoque";
import type { OrcamentoPEResumo } from "./cloud-orcamentos-pe";
import type { Briefing } from "./cloud-briefings";
import type { Ci } from "./cloud-cis";
import type { Painel, Vinheta } from "./cloud-paineis";
import type { PontoMidia } from "./cloud-midia";

const hoje = "2026-12-04";
const produto = (p: Partial<ProdutoEstoque>) =>
  ({ ativo: true, estoqueMinimo: null, quantidade: 0, fornecedor: null, ...p }) as ProdutoEstoque;
const briefing = (b: Partial<Briefing>) =>
  ({
    destino: "criacao",
    status: "novo",
    cliente: "Cliente",
    titulo: "Fachada",
    vendedor: "",
    descricao: "texto",
    formatos: "3 x 1 m",
    identidade: "logo",
    prazo: "2026-12-10",
    responsavelNome: "",
    createdAt: "2026-12-01T10:00:00Z",
    ...b,
  }) as Briefing;

describe("Compras e Estoque", () => {
  it("lista abaixo do mínimo e o que falta para cada serviço", () => {
    const e = montarEntradaSkillCompras({
      hoje,
      produtos: [
        produto({ id: "a", codigo: "05.0001", nome: "ACM", quantidade: 2, estoqueMinimo: 5 }),
        produto({ id: "b", codigo: "06.0001", nome: "Fita", quantidade: 10, estoqueMinimo: 5 }),
        produto({ id: "c", codigo: "06.0002", nome: "Cola", quantidade: 0 }),
      ],
      previsao: [
        {
          id: "a",
          codigo: "05.0001",
          nome: "ACM",
          ativo: true,
          saldo: 2,
          reservado: 6,
          falta: 4,
          faltaComMinimo: 9,
        } as PrevisaoEstoque,
        {
          id: "b",
          codigo: "06.0001",
          nome: "Fita",
          ativo: true,
          saldo: 10,
          reservado: 1,
          falta: 0,
          faltaComMinimo: 0,
        } as PrevisaoEstoque,
      ],
      demanda: [
        {
          produtoId: "a",
          contaNaPrevisao: true,
          pendente: 6,
          ordemNumero: 1063,
          ordemStatus: "Aguardando",
          vendaTipo: "pedido",
          vendaNumero: 88,
          cliente: "Loja",
          itemDescricao: "Fachada",
        } as MaterialItem,
      ],
    });
    expect(e.itens_abaixo_do_minimo.map((i) => [i.codigo, i.repor_ate_minimo])).toEqual([
      ["05.0001", 3],
    ]);
    expect(e.faltas_para_servicos).toHaveLength(1);
    expect(e.faltas_para_servicos[0]!.servicos[0]).toMatchObject({
      os: 1063,
      pedido: 88,
      pendente: 6,
    });
    expect(e.totais.sem_estoque_minimo_definido).toBe(1);
  });
});

describe("Orçamentos", () => {
  it("separa a fila e acha briefing de orçamento sem orçamento", () => {
    const o = (x: Partial<OrcamentoPEResumo>) =>
      ({
        numero: 1,
        mes: 12,
        ano: 2026,
        cliente: "C",
        informacoes: "",
        revisao: 0,
        custo: 100,
        briefingId: null,
        vendaId: null,
        createdAt: "2026-12-01T00:00:00Z",
        updatedAt: "2026-12-02T00:00:00Z",
        ...x,
      }) as OrcamentoPEResumo;
    const e = montarEntradaSkillOrcamentos({
      hoje,
      orcamentos: [
        o({ situacao: "em_orcamento", briefingId: "b1" }),
        o({ numero: 2, situacao: "aguardando_aprovacao" }),
        o({ numero: 3, situacao: "aprovado" }),
        o({ numero: 4, situacao: "aprovado", vendaId: "v" }),
      ],
      briefings: [
        briefing({ id: "b1", numero: 1, destino: "projetos_especiais" }),
        briefing({ id: "b2", numero: 2, destino: "projetos_especiais" }),
        briefing({ id: "b3", numero: 3, destino: "criacao" }),
      ],
    });
    expect(e.fila_projetos[0]).toMatchObject({
      orcamento: "Nº 01 · DEZEMBRO/2026",
      situacao: "COM_PROJETOS",
      dias_desde_ultima_mudanca: 2,
    });
    expect(e.aguardando_gestao).toHaveLength(1);
    expect(e.fechados_sem_proposta.map((x) => x.orcamento)).toEqual(["Nº 03 · DEZEMBRO/2026"]);
    expect(e.briefings_de_orcamento_sem_orcamento.map((b) => b.briefing)).toEqual([2]);
  });
});

describe("Mapeamento", () => {
  it("conta livres e reservados das próximas bi-semanas e lista as colagens", () => {
    const ponto = (id: string, codigo: string, status = "Ativo") =>
      ({
        id,
        codigo,
        status,
        tipoNome: "Outdoor",
        bairro: "Centro",
        cidade: "BH",
        endereco: "Rua",
      }) as PontoMidia;
    const e = montarEntradaSkillMapeamento({
      hoje,
      pontos: [
        ponto("p1", "OUT-1"),
        ponto("p2", "OUT-2"),
        ponto("p3", "OUT-3"),
        ponto("p4", "OUT-4", "Inativo"),
      ],
      calendario: [
        { ano: 2026, numero: 24, codigoSige: 48, inicio: "2026-11-16", fim: "2026-11-29" },
        { ano: 2026, numero: 25, codigoSige: 50, inicio: "2026-11-30", fim: "2026-12-13" },
        { ano: 2026, numero: 26, codigoSige: 52, inicio: "2026-12-14", fim: "2026-12-27" },
      ],
      ocupacao: [
        { ano: 2026, bissemana: 26, pontoId: "p1", status: "Ocupado", cliente: "A" },
        { ano: 2026, bissemana: 26, pontoId: "p2", status: "Reservado", cliente: "B" },
      ],
      ordensColagem: [
        {
          numero: 7,
          status: "Aguardando",
          dataPrevista: "2026-12-14",
          pontoId: "p1",
          bissemanaAno: 2026,
          bissemanaNumero: 26,
          cliente: "A",
        },
        {
          numero: 8,
          status: "Concluída",
          dataPrevista: "2026-11-30",
          pontoId: "p2",
          bissemanaAno: 2026,
          bissemanaNumero: 25,
          cliente: "B",
        },
      ],
    });
    expect(e.bissemanas.map((b) => b.bissemana)).toEqual(["B50", "B52"]);
    expect(e.bissemanas[0]).toMatchObject({ em_andamento: true, livres: 3 });
    expect(e.bissemanas[1]).toMatchObject({
      livres: 1,
      ocupados: 1,
      dias_para_inicio: 10,
      codigos_livres: ["OUT-3"],
    });
    expect(e.bissemanas[1]!.reservados_sem_confirmacao).toEqual([{ ponto: "OUT-2", cliente: "B" }]);
    expect(e.ordens_de_colagem_abertas).toEqual([
      expect.objectContaining({ os: 7, ponto: "OUT-1", bissemana: "B52" }),
    ]);
  });
});

describe("Criação", () => {
  it("marca briefing incompleto, CI esperando e vinheta vencendo", () => {
    const e = montarEntradaSkillCriacao({
      hoje,
      briefings: [
        briefing({ numero: 1, identidade: "", prazo: null }),
        briefing({ numero: 2 }),
        briefing({ numero: 3, status: "concluido" }),
      ],
      cis: [
        {
          rotulo: "01/Dez",
          cliente: "X",
          tipo: "venda",
          inicio: "2026-12-06",
          fim: "2026-12-20",
          paineis: [
            { painelId: "rgb1", status: "pendente", renovacao: false },
            { painelId: "rgb2", status: "aprovada", renovacao: false },
          ],
        } as unknown as Ci,
        {
          rotulo: "02/Dez",
          cliente: "Y",
          tipo: "venda",
          inicio: null,
          fim: null,
          paineis: [{ painelId: "rgb1", status: "aprovada", renovacao: false }],
        } as unknown as Ci,
      ],
      paineis: [
        { id: "rgb1", codigo: "RGB1", nome: "RGB 1", espacos: 12 } as Painel,
        { id: "rgb2", codigo: "RGB2", nome: "RGB 2", espacos: 12 } as Painel,
      ],
      vinhetas: [
        {
          painelId: "rgb1",
          posicao: 1,
          cliente: "A",
          ci: "",
          tipo: "venda",
          fim: "2026-12-06",
        } as Vinheta,
        {
          painelId: "rgb1",
          posicao: 2,
          cliente: "B",
          ci: "",
          tipo: "venda",
          fim: "2026-12-30",
        } as Vinheta,
        {
          painelId: "rgb2",
          posicao: 1,
          cliente: "C",
          ci: "",
          tipo: "venda",
          fim: "2026-12-01",
        } as Vinheta,
      ],
    });
    expect(e.briefings_criacao_abertos.map((b) => [b.briefing, b.briefing_completo])).toEqual([
      [2, true],
      [1, false],
    ]);
    expect(e.briefings_criacao_abertos[1]!.campos_vazios).toEqual(["identidade visual", "prazo"]);
    expect(e.cis_aguardando_criacao).toEqual([
      expect.objectContaining({ ci: "01/Dez", paineis_pendentes: ["RGB1"], dias_para_inicio: 2 }),
    ]);
    expect(
      e.vinhetas_vencendo_ou_vencidas.map((v) => [v.cliente, v.dias_para_vencer, v.vencida]),
    ).toEqual([
      ["C", -3, true],
      ["A", 2, false],
    ]);
    expect(e.paineis[0]).toMatchObject({ codigo: "RGB1", ocupados: 2 });
  });
});
