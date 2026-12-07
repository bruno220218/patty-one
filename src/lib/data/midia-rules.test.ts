import { describe, expect, it } from "vitest";
import {
  alternarStatus,
  codigoBissemana,
  conflitosPorData,
  ocupacaoParaVenda,
  localDoSige,
  medidasDoSige,
  prepararPontosSige,
  tipoDoSige,
  bissemanaAtual,
  bissemanasDoAno,
  canEditarMidia,
  canMarcarOcupacao,
  contarPorStatus,
  criarMapaOcupacao,
  filtrarPorOcupacao,
  parseCoord,
  parseMedida,
  PROXIMO_STATUS,
  rotuloBissemana,
  statusDoPonto,
  validarPonto,
  type PeriodoOficial,
  type PontoForm,
} from "./midia-rules";
import type { CurrentUser } from "./types";

const user = (...funcoes: string[]) =>
  ({
    id: "u",
    email: null,
    name: "U",
    isMember: true,
    isGestor: funcoes.includes("gestor"),
    isComercial: false,
    funcoes,
  }) as CurrentUser;

const calendario: PeriodoOficial[] = [
  { ano: 2026, numero: 23, codigoSige: 46, inicio: "2026-11-02", fim: "2026-11-15" },
  { ano: 2026, numero: 1, codigoSige: 2, inicio: "2025-12-29", fim: "2026-01-11" },
  { ano: 2027, numero: 1, codigoSige: 2, inicio: "2026-12-28", fim: "2027-01-10" },
];

describe("mídia: calendário", () => {
  it("ordena o ano e mostra o código do SIGE", () => {
    const b = bissemanasDoAno(2026, calendario);
    expect(b.map((x) => x.numero)).toEqual([1, 23]);
    expect(rotuloBissemana(b[1]!)).toBe("B46 · 02/11–15/11");
  });
  it("acha a bi-semana de hoje, inclusive na virada do ano", () => {
    expect(bissemanaAtual("2026-11-14", calendario)).toEqual({ ano: 2026, numero: 23 });
    expect(bissemanaAtual("2026-12-28", calendario)).toEqual({ ano: 2027, numero: 1 });
    expect(bissemanaAtual("2030-05-01", calendario)).toEqual({ ano: 2030, numero: 0 });
  });
});

describe("mídia: ocupação", () => {
  const pontos = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const mapa = criarMapaOcupacao([
    { pontoId: "a", bissemana: 5, status: "Ocupado", cliente: "X" },
    { pontoId: "b", bissemana: 5, status: "Reservado", cliente: null },
    { pontoId: "a", bissemana: 6, status: "Livre", cliente: null },
  ]);
  it("sem registro é Livre", () => {
    expect(statusDoPonto(mapa, "c", 5)).toBe("Livre");
    expect(statusDoPonto(mapa, "a", 6)).toBe("Livre");
  });
  it("filtra e conta por situação", () => {
    expect(filtrarPorOcupacao(pontos, mapa, 5, ["Livre", "Reservado"]).map((p) => p.id)).toEqual([
      "b",
      "c",
    ]);
    expect(filtrarPorOcupacao(pontos, mapa, 5, []).length).toBe(3);
    expect(contarPorStatus(pontos, mapa, 5)).toEqual({ Livre: 1, Reservado: 1, Ocupado: 1 });
  });
  it("clique alterna e o chip entra e sai", () => {
    expect(PROXIMO_STATUS[PROXIMO_STATUS[PROXIMO_STATUS.Livre]]).toBe("Livre");
    expect(alternarStatus(["Livre"], "Ocupado")).toEqual(["Livre", "Ocupado"]);
    expect(alternarStatus(["Livre", "Ocupado"], "Livre")).toEqual(["Ocupado"]);
  });
  it("quem edita pontos e quem marca bi-semanas", () => {
    expect(canEditarMidia(user("pcp"))).toBe(true);
    expect(canEditarMidia(user("producao"))).toBe(false);
    expect(canMarcarOcupacao(user("comercial"))).toBe(true);
    expect(canMarcarOcupacao(user("pcp"))).toBe(false);
  });
});

describe("mídia: ponto", () => {
  const base: PontoForm = {
    codigo: "",
    nome: "Outdoor Av. Brasil",
    tipoId: "t",
    endereco: "",
    bairro: "",
    cidade: "",
    estado: "",
    referencia: "",
    latitude: "",
    longitude: "",
    faces: "1",
    largura: "",
    altura: "",
    iluminado: false,
    status: "Ativo",
    observacao: "",
    proprietario: "",
    tamanhoImpressao: "",
    estrutura: "",
  };
  it("lê coordenadas e medidas", () => {
    expect(parseCoord("-23,5505201", "lat")).toBe(-23.55052);
    expect(parseCoord("200", "lng")).toBe("invalido");
    expect(parseCoord(" ", "lat")).toBeNull();
    expect(parseMedida("9,5")).toBe(9.5);
    expect(parseMedida("0")).toBe("invalido");
  });
  it("valida o formulário", () => {
    expect(validarPonto(base)).toBeNull();
    expect(validarPonto({ ...base, nome: " " })).toMatch(/nome/);
    expect(validarPonto({ ...base, tipoId: "" })).toMatch(/tipo/);
    expect(validarPonto({ ...base, latitude: "-23,5" })).toMatch(/juntas/);
    expect(validarPonto({ ...base, faces: "0" })).toMatch(/Faces/);
    expect(validarPonto({ ...base, estado: "MGS" })).toMatch(/UF/);
  });
});

describe("ocupação vinda das vendas (0065)", () => {
  const venda = (
    p: Partial<import("./midia-rules").OcupacaoVenda> & { vendaId: string },
  ): import("./midia-rules").OcupacaoVenda => ({
    itemId: p.vendaId,
    vendaTipo: "proposta",
    vendaNumero: 1,
    propostaId: null,
    cliente: "Cliente",
    pontoId: "p",
    ano: 2027,
    bissemana: 3,
    inicio: "2027-01-25",
    fim: "2027-02-07",
    porBissemana: true,
    status: "Reservado",
    ...p,
  });

  it("junta reservas e pedidos por bi-semana e ignora a própria venda", () => {
    const m = ocupacaoParaVenda(
      [
        venda({ vendaId: "a", vendaNumero: 7 }),
        venda({ vendaId: "b", vendaTipo: "pedido", vendaNumero: 2, status: "Ocupado" }),
        venda({ vendaId: "eu", bissemana: 4 }),
        venda({ vendaId: "meuPedido", propostaId: "eu", bissemana: 5, status: "Ocupado" }),
      ],
      [{ ano: 2027, bissemana: 6, status: "Ocupado", cliente: "Permuta" }],
      ["eu"],
    );
    expect(m.get(202703)).toEqual({
      status: "Ocupado",
      quem: ["Proposta nº 7 · Cliente", "Pedido nº 2 · Cliente"],
    });
    expect(m.has(202704)).toBe(false);
    expect(m.has(202705)).toBe(false);
    expect(m.get(202706)).toEqual({ status: "Ocupado", quem: ["Marcado à mão · Permuta"] });
  });

  it("conflito por datas só quando os períodos se cruzam", () => {
    const vs = [
      venda({
        vendaId: "x",
        inicio: "2027-01-10",
        fim: "2027-01-20",
        status: "Ocupado",
        vendaTipo: "pedido",
      }),
      venda({ vendaId: "x", itemId: "x", bissemana: 2, inicio: "2027-01-10", fim: "2027-01-20" }),
      venda({ vendaId: "y", inicio: "2027-02-01", fim: "2027-02-10" }),
    ];
    expect(conflitosPorData(vs, "2027-01-15", "2027-01-31", [])).toEqual([
      { status: "Ocupado", quem: "Pedido nº 1 · Cliente", inicio: "2027-01-10", fim: "2027-01-20" },
    ]);
    expect(conflitosPorData(vs, "2027-01-21", "2027-01-31", [])).toEqual([]);
    expect(conflitosPorData(vs, "", "", [])).toEqual([]);
  });

  it("código da bi-semana", () => expect(codigoBissemana({ ano: 2026, numero: 25 })).toBe(202625));
});

describe("pontos do SIGE", () => {
  const cab = [
    "#",
    "Código",
    "#",
    "Tipo",
    "Local",
    "Proprietário",
    "LxA",
    "Tam.",
    "Impressão",
    "Estrutura",
    "Iluminação",
  ];
  it("splits the location, sizes and code", () => {
    const [p] = prepararPontosSige([
      cab,
      [
        "11186",
        "1186#R",
        " ",
        "OUTDOOR",
        "AV. PEDRO / ESTACIONAMENTO - 04 / HORTO / IPATINGA",
        "SHOPPING",
        "9,00 x 3,00 m",
        "27,00",
        "8.75 X 2.88 m",
        "MADEIRA",
        "",
      ],
    ]);
    expect(p).toEqual({
      codigo: "1186",
      codigo_sige: "1186#R",
      id_sige: "11186",
      tipo: "Outdoor",
      nome: "AV. PEDRO - ESTACIONAMENTO - 04",
      endereco: "AV. PEDRO",
      referencia: "ESTACIONAMENTO - 04",
      bairro: "HORTO",
      cidade: "IPATINGA",
      largura: 9,
      altura: 3,
      proprietario: "SHOPPING",
      tamanho_impressao: "8.75 X 2.88 m",
      estrutura: "MADEIRA",
    });
  });
  it("handles missing location, empty sizes, new types and repeated codes", () => {
    const r = prepararPontosSige([
      cab,
      [
        "1IQA01",
        "IQA01",
        "",
        "PAINEL IQA",
        "*** SEM IMAGEM ***",
        "USIMINAS",
        "",
        "0,00",
        "0.00 X 0.00 m",
        "ACO",
        "",
      ],
      ["", "", "", "OUTDOOR", "", "", "", "", "", "", ""],
      ["1", "007", "", "FRONT LIGHT", "A / B / C / D / E", "", "7,00 x 3,60 m", "", "m", "", ""],
      [
        "2",
        "007",
        "",
        "FRONT LIGHT",
        "RUA X / REF / CENTRO / IPATINGA",
        "",
        "7,00 x 3,60 m",
        "",
        "m",
        "",
        "",
      ],
    ]);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({
      codigo: "IQA01",
      tipo: "Painel IQA",
      nome: "Painel IQA IQA01",
      endereco: "",
      largura: null,
      tamanho_impressao: "",
    });
    expect(r[1]).toMatchObject({
      codigo: "007",
      id_sige: "2",
      tipo: "Front-light",
      referencia: "REF",
      tamanho_impressao: "",
    });
  });
  it("keeps a multi-part reference together", () => {
    expect(localDoSige("RUA / REF 1 / REF 2 / BAIRRO / CIDADE")).toEqual({
      endereco: "RUA",
      referencia: "REF 1 / REF 2",
      bairro: "BAIRRO",
      cidade: "CIDADE",
    });
  });
  it("maps SIGE types and refuses another sheet", () => {
    expect(tipoDoSige("OUTDOOR EXCLUSIVO")).toBe("Outdoor exclusivo");
    // Same names migration 0068 gave the old types.
    expect(tipoDoSige("PATTY MOVEL (CONVENCIONAL)")).toBe("Patty Móvel (convencional)");
    expect(tipoDoSige("OUTDOOR USIMINAS INTERNO")).toBe("Outdoor Usiminas interno");
    expect(tipoDoSige("PAINEL ADESIVADO OU LONADO")).toBe("Painel adesivado ou lonado");
    expect(tipoDoSige("PAINEL DE ESTRADA")).toBe("Painel de estrada");
    expect(tipoDoSige("PAINEL ELETRONICO RGB")).toBe("Painel de LED");
    expect(medidasDoSige("15,00 x 5,00 m")).toEqual([15, 5]);
    expect(() => prepararPontosSige([["Nome", "Valor"]])).toThrow(/Código e Tipo/);
  });
});
