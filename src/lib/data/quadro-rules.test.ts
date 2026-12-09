import { linkDoMapa, mensagemDoLink } from "./link-equipe";
import { describe, expect, it } from "vitest";
import {
  avisosDaProgramacao,
  entraNaProgramacao,
  nomesCurtos,
  pessoalDoDia,
  equipesDoTipo,
  filtrarItensAProgramar,
  filtrarServicosProgramacao,
  FILTROS_PROGRAMACAO_PADRAO,
  setorExterno,
  temFiltroProgramacao,
  gruposDoLink,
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
    expect(
      montarQuadro([], equipes, diasDoQuadro("2026-12-07"), "", true)
        .map((l) => l.titulo)
        .slice(-1),
    ).toEqual(["Sem equipe"]);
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

describe("gruposDoLink", () => {
  const s = (o: Partial<Parameters<typeof gruposDoLink>[0][number]>) => ({
    data: "2026-12-07",
    setor: "Externo",
    equipeId: null,
    equipeNome: "",
    liderId: null,
    liderNome: "",
    ...o,
  });
  it("agrupa por equipe e por líder sem equipe, só no dia", () => {
    const r = gruposDoLink(
      [
        s({ equipeId: "e1", equipeNome: "Equipe B" }),
        s({ equipeId: "e1", equipeNome: "Equipe B", liderId: "l9" }),
        s({ liderId: "l1", liderNome: "Ana" }),
        s({}),
        s({ equipeId: "e2", equipeNome: "Equipe A", data: "2026-12-08" }),
        s({ equipeId: "e3", equipeNome: "Colagem", setor: "Colagem" }),
      ],
      "2026-12-07",
    );
    expect(r.semEquipe).toBe(1);
    expect(r.grupos.map((g) => [g.chave, g.titulo, g.qtd])).toEqual([
      ["equipe:e3", "Colagem", 1],
      ["lider:l1", "Ana", 1],
      ["equipe:e1", "Equipe B", 2],
    ]);
    expect(r.grupos[1]).toMatchObject({ liderId: "l1" });
    expect(r.grupos[1]?.equipeId).toBeUndefined();
  });
});

describe("link da equipe", () => {
  it("monta o link do mapa pelas coordenadas, endereço ou local", () => {
    const ponto = { codigo: "P1", nome: "X", latitude: -20.1, longitude: -40.2, endereco: "Rua A" };
    expect(linkDoMapa({ ponto, local: "", cliente: "" })).toContain("query=-20.1,-40.2");
    expect(
      linkDoMapa({ ponto: { ...ponto, latitude: null }, local: "Outro", cliente: "" }),
    ).toContain("query=Rua%20A");
    expect(linkDoMapa({ ponto: null, local: "Av. B, 10", cliente: "" })).toContain("Av.%20B");
    expect(linkDoMapa({ ponto: null, local: " ", cliente: "C" })).toBeNull();
  });
  it("escreve a mensagem do WhatsApp", () => {
    const m = mensagemDoLink("Equipe 1", "07/12/2026", "https://x/equipe/abc", 2);
    expect(m).toContain("Equipe 1 (2 serviços)");
    expect(m.endsWith("https://x/equipe/abc")).toBe(true);
    expect(mensagemDoLink("L", "d", "u", 1)).toContain("(1 serviço)");
  });
});

describe("avisosDaProgramacao", () => {
  const hoje = "2026-12-07";
  const s = (
    id: string,
    o: Partial<{
      data: string;
      status: string;
      equipeId: string | null;
      liderId: string | null;
    }> = {},
  ) => ({
    id,
    data: hoje,
    status: "Programado",
    equipeId: "e1",
    liderId: null,
    ...o,
  });
  it("junta sem baixa, depois do prazo, sem equipe e prazos sem data", () => {
    const r = avisosDaProgramacao(
      {
        itens: [
          s("a", { data: "2026-12-09" }),
          s("b", { equipeId: null }),
          s("c", { equipeId: null, liderId: "l1" }),
          s("d", { equipeId: null, status: "Concluído" }),
          s("e", { data: "2026-12-08" }),
        ],
        semBaixa: [s("x", { data: "2026-12-04" }), s("w", { data: "2026-12-01" })],
        pendencias: [s("p", { data: "2026-12-02", status: "Não realizado" })],
        aProgramar: [
          { prazo: "2026-12-05" },
          { prazo: "2026-12-09" },
          { prazo: "2026-12-10" },
          { prazo: null },
        ],
        prazos: { a: "2026-12-08", e: "2026-12-08", d: "2026-12-01" },
      },
      hoje,
    );
    expect(r.map((a) => [a.id, a.servicos.map((x) => x.id), a.itens.length])).toEqual([
      ["sem_baixa", ["w", "x"], 0],
      ["pendentes", ["p"], 0],
      ["depois_do_prazo", ["a"], 0],
      ["vencido_sem_data", [], 1],
      ["vencendo_sem_data", [], 1],
      ["sem_equipe", ["b"], 0],
    ]);
    expect(r[0]?.titulo).toBe("2 serviços sem baixa");
    expect(r[3]?.titulo).toBe("1 pedido com prazo vencido e sem data");
  });
  it("sem nada a avisar, lista vazia", () => {
    expect(
      avisosDaProgramacao(
        { itens: [s("a")], semBaixa: [], pendencias: [], aProgramar: [], prazos: {} },
        hoje,
      ),
    ).toEqual([]);
  });
});

describe("filtros da Programação", () => {
  const hoje = "2026-12-07";
  const srv = (id: string, setor: string, status = "Programado", extra = {}) => ({
    id,
    setor,
    cliente: "Cliente " + id,
    servico: "Lona",
    local: "",
    equipeNome: "",
    liderNome: "",
    ordemNumero: null as number | null,
    status,
    ...extra,
  });
  const servicos = [
    srv("a", "Externa", "Programado", { cliente: "Unileste", ordemNumero: 42 }),
    srv("b", "Corte", "Concluído", { servico: "Fachada ACM" }),
    srv("c", "Produção", "Em andamento", { local: "Rua São José, Ipatinga" }),
  ];
  const prazos = { a: "2026-12-05", b: "2026-12-01", c: "2026-12-20" };
  const f = (x: Partial<typeof FILTROS_PROGRAMACAO_PADRAO>) => ({
    ...FILTROS_PROGRAMACAO_PADRAO,
    ...x,
  });
  const ids = (l: { id: string }[]) => l.map((s) => s.id).join(",");

  it("acha o serviço pelo número da liberação", () => {
    const comLib = [...servicos, srv("d", "Externa", "Programado", { liberacaoNumero: 19 })];
    expect(ids(filtrarServicosProgramacao(comLib, f({ busca: "lib 19" }), prazos, hoje))).toBe("d");
    expect(
      ids(filtrarServicosProgramacao(comLib, f({ busca: "Liberação 19" }), prazos, hoje)),
    ).toBe("d");
  });

  it("interna × externa pelo setor Externa", () => {
    expect(setorExterno("Externa")).toBe(true);
    expect(setorExterno(" externo ")).toBe(true);
    expect(setorExterno("Projetos especiais")).toBe(false);
    expect(ids(filtrarServicosProgramacao(servicos, f({ tipo: "externa" }), prazos, hoje))).toBe(
      "a",
    );
    expect(ids(filtrarServicosProgramacao(servicos, f({ tipo: "interna" }), prazos, hoje))).toBe(
      "b,c",
    );
    expect(equipesDoTipo([{ setor: "Externa" }, { setor: "Corte" }], "interna")).toEqual([
      { setor: "Corte" },
    ]);
  });

  it("busca sem acento em cliente, serviço, local e OP", () => {
    expect(ids(filtrarServicosProgramacao(servicos, f({ busca: "unileste" }), prazos, hoje))).toBe(
      "a",
    );
    expect(ids(filtrarServicosProgramacao(servicos, f({ busca: "op 42" }), prazos, hoje))).toBe(
      "a",
    );
    expect(ids(filtrarServicosProgramacao(servicos, f({ busca: "acm" }), prazos, hoje))).toBe("b");
    expect(ids(filtrarServicosProgramacao(servicos, f({ busca: "sao jose" }), prazos, hoje))).toBe(
      "c",
    );
  });

  it("prazo e situação", () => {
    // atrasado concluído não conta como atrasado
    expect(ids(filtrarServicosProgramacao(servicos, f({ prazo: "atrasados" }), prazos, hoje))).toBe(
      "a",
    );
    expect(ids(filtrarServicosProgramacao(servicos, f({ prazo: "30dias" }), prazos, hoje))).toBe(
      "c",
    );
    expect(ids(filtrarServicosProgramacao(servicos, f({ prazo: "sem_prazo" }), {}, hoje))).toBe(
      "a,b,c",
    );
    expect(
      ids(filtrarServicosProgramacao(servicos, f({ situacao: "Concluído" }), prazos, hoje)),
    ).toBe("b");
    expect(temFiltroProgramacao(FILTROS_PROGRAMACAO_PADRAO)).toBe(false);
    expect(temFiltroProgramacao(f({ tipo: "interna" }))).toBe(true);
  });

  it("a programar: externa quando tem local; situação esconde", () => {
    const itens = [
      {
        rotulo: "OP 1",
        titulo: "Unileste",
        detalhe: "Placa",
        local: "Av. Brasil",
        prazo: "2026-12-01",
      },
      { rotulo: "Lib. 72", titulo: "WR", detalhe: "Adesivo", local: "", prazo: null },
    ];
    expect(
      filtrarItensAProgramar(itens, f({ tipo: "externa" }), hoje).map((i) => i.rotulo),
    ).toEqual(["OP 1"]);
    expect(
      filtrarItensAProgramar(itens, f({ tipo: "interna" }), hoje).map((i) => i.rotulo),
    ).toEqual(["Lib. 72"]);
    expect(
      filtrarItensAProgramar(itens, f({ prazo: "atrasados" }), hoje).map((i) => i.rotulo),
    ).toEqual(["OP 1"]);
    expect(
      filtrarItensAProgramar(itens, f({ busca: "lib. 72" }), hoje).map((i) => i.rotulo),
    ).toEqual(["Lib. 72"]);
    expect(filtrarItensAProgramar(itens, f({ situacao: "Programado" }), hoje)).toEqual([]);
  });
});

describe("pessoalDoDia", () => {
  const col = (id: string, nome: string, ativo = true) => ({ id, nome, ativo });
  const colaboradores = [
    col("a", "Ana"),
    col("b", "Bruno"),
    col("c", "Carlos"),
    col("x", "Xavier", false),
  ];
  const serv = (o: Partial<Parameters<typeof pessoalDoDia>[0][number]>) => ({
    data: "2026-12-08",
    status: "Programado",
    equipeNome: "Equipe 1",
    cliente: "Cliente",
    servico: "Instalação",
    liderId: null,
    ajudantes: [],
    ...o,
  });

  it("separates who is on a service that day from who is free", () => {
    const r = pessoalDoDia(
      [
        serv({ liderId: "a", ajudantes: [{ id: "b" }] }),
        serv({ liderId: "b", equipeNome: "", cliente: "Loja" }),
        serv({ liderId: "c", data: "2026-12-09" }),
      ],
      colaboradores,
      "2026-12-08",
    );
    expect(r.escalados.map((e) => [e.colaborador.id, e.onde])).toEqual([
      ["a", ["Equipe 1"]],
      ["b", ["Equipe 1", "Loja"]],
    ]);
    expect(r.disponiveis.map((c) => c.id)).toEqual(["c"]);
  });

  it("does not hold people on a Não realizado service", () => {
    const r = pessoalDoDia(
      [serv({ liderId: "a", status: "Não realizado" })],
      colaboradores,
      "2026-12-08",
    );
    expect(r.escalados).toEqual([]);
    expect(r.disponiveis.map((c) => c.id)).toEqual(["a", "b", "c"]);
  });
});

describe("nomesCurtos", () => {
  it("uses first names and adds an initial when they repeat", () => {
    expect(nomesCurtos(["João Silva", "João Pereira", "Maria Souza"])).toEqual([
      "João S.",
      "João P.",
      "Maria",
    ]);
  });
});

describe("nomesCurtos with the whole staff", () => {
  it("adds the initial when the namesake is in the other list", () => {
    expect(
      nomesCurtos(["João Pereira", "Rafael"], ["João Silva", "João Pereira", "Rafael"]),
    ).toEqual(["João P.", "Rafael"]);
  });
});

describe("entraNaProgramacao", () => {
  const processos = [
    { id: "ext", programacao: true },
    { id: "fin", programacao: false },
  ];
  it("keeps only people in a processo that entra na programação", () => {
    expect(entraNaProgramacao([], processos)).toBe(false);
    expect(entraNaProgramacao([], [])).toBe(true);
    expect(entraNaProgramacao(["fin", "ext"], processos)).toBe(true);
    expect(entraNaProgramacao(["fin"], processos)).toBe(false);
  });
  it("leaves people out of the free list when they aren't in the programação", () => {
    const r = pessoalDoDia(
      [],
      [
        { id: "a", nome: "Ana", ativo: true, naProgramacao: false },
        { id: "b", nome: "Bia", ativo: true },
      ],
      "2026-12-08",
    );
    expect(r.disponiveis.map((c) => c.id)).toEqual(["b"]);
  });
});
