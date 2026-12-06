import { describe, expect, it } from "vitest";
import {
  diasDoQuadro,
  itensAProgramar,
  lerAlvo,
  montarQuadro,
  prazoDaOrdem,
  rotuloDiaQuadro,
} from "./quadro-rules";

const s = (
  id: string,
  data: string,
  equipeId: string | null,
  extra: Partial<{
    setor: string;
    horaInicio: string | null;
    posicao: number;
    equipeNome: string;
  }> = {},
) => ({
  id,
  data,
  equipeId,
  equipeNome: "",
  setor: "Externa",
  horaInicio: null,
  posicao: 1,
  ...extra,
});

const equipes = [
  { id: "a", nome: "Colagem 1", setor: "Externa", ativo: true },
  { id: "b", nome: "Instalação", setor: "Externa", ativo: true },
  { id: "c", nome: "Corte", setor: "Corte", ativo: true },
  { id: "d", nome: "Antiga", setor: "Externa", ativo: false },
];

describe("quadro da semana", () => {
  it("shows Monday to Saturday, and Sunday only when it has services", () => {
    expect(diasDoQuadro("2026-12-09")).toEqual([
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
    expect(diasDoQuadro("2026-12-09", [{ data: "2026-12-13" }])).toHaveLength(7);
  });

  it("one row per active team of the sector, plus teams with services and Sem equipe", () => {
    const dias = diasDoQuadro("2026-12-07");
    const linhas = montarQuadro(
      [
        s("1", "2026-12-07", "a", { horaInicio: "10:00" }),
        s("2", "2026-12-07", "a", { horaInicio: "08:00" }),
        s("3", "2026-12-08", "a", { posicao: 2 }),
        s("4", "2026-12-08", null),
        s("5", "2026-12-09", "d"),
        s("6", "2026-12-09", "c", { setor: "Corte" }),
        s("7", "2026-12-20", "a"),
      ],
      equipes,
      dias,
      "Externa",
    );
    expect(linhas.map((l) => l.titulo)).toEqual([
      "Antiga",
      "Colagem 1",
      "Instalação",
      "Sem equipe",
    ]);
    const colagem = linhas[1]!;
    expect(colagem.total).toBe(3);
    expect(colagem.dias["2026-12-07"]!.map((x) => x.id)).toEqual(["2", "1"]);
    expect(linhas[3]!.dias["2026-12-08"]!.map((x) => x.id)).toEqual(["4"]);
  });

  it("every sector when none is chosen", () => {
    const linhas = montarQuadro([], equipes, diasDoQuadro("2026-12-07"), "");
    expect(linhas.map((l) => l.titulo)).toEqual(["Corte", "Colagem 1", "Instalação"]);
  });

  it("labels the order deadline", () => {
    const hoje = "2026-12-07";
    expect(prazoDaOrdem(null, hoje)).toEqual({ tom: "neutro", texto: "Sem prazo" });
    expect(prazoDaOrdem("2026-12-06", hoje)).toEqual({ tom: "perigo", texto: "Atrasada 1 dia" });
    expect(prazoDaOrdem("2026-12-01", hoje).texto).toBe("Atrasada 6 dias");
    expect(prazoDaOrdem("2026-12-07", hoje)).toEqual({ tom: "aviso", texto: "Prazo hoje" });
    expect(prazoDaOrdem("2026-12-08", hoje).texto).toBe("Prazo amanhã");
    expect(prazoDaOrdem("2026-12-09", hoje).texto).toBe("Prazo em 2 dias");
    expect(prazoDaOrdem("2026-12-20", hoje)).toEqual({ tom: "neutro", texto: "Prazo 20/12" });
  });

  it("labels the day", () => {
    expect(rotuloDiaQuadro("2026-12-07")).toBe("seg 07/12");
    expect(rotuloDiaQuadro("2026-12-13")).toBe("dom 13/12");
  });
});

describe("a programar", () => {
  const ordem = (numero: number, dataPrevista: string | null) => ({
    id: `o${numero}`,
    numero,
    descricao: "Lona",
    dataPrevista,
    clienteNome: "Loja",
    servicoNome: "",
    localInstalacao: "Av. 1",
  });
  const lib = (numero: number, dataEntrega: string | null) => ({
    id: `l${numero}`,
    numero,
    cliente: "",
    endereco: "Rua 2",
    dataEntrega,
    servicos: "Fachada",
  });
  it("joins orders and liberações by deadline", () => {
    const itens = itensAProgramar(
      [ordem(10, null), ordem(11, "2026-12-09")],
      [lib(5, "2026-12-08"), lib(6, null)],
    );
    expect(itens.map((i) => i.rotulo)).toEqual(["Lib. 5", "OP 11", "Lib. 6", "OP 10"]);
    expect(itens[0]).toMatchObject({
      chave: "liberacao:l5",
      titulo: "Liberação nº 5",
      local: "Rua 2",
    });
    expect(itens[1]).toMatchObject({ chave: "ordem:o11", titulo: "Loja", detalhe: "Lona" });
  });
  it("reads drop targets", () => {
    expect(lerAlvo("dia|2026-12-08")).toEqual({ data: "2026-12-08", equipeId: null });
    expect(lerAlvo("celula|2026-12-08|e1")).toEqual({ data: "2026-12-08", equipeId: "e1" });
    expect(lerAlvo("celula|2026-12-08|")).toEqual({ data: "2026-12-08", equipeId: "" });
    expect(lerAlvo("x|2026-12-08")).toBeNull();
    expect(lerAlvo("dia|ontem")).toBeNull();
  });
});
