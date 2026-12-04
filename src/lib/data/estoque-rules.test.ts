import { describe, expect, it } from "vitest";
import {
  canExcluirMovimento,
  canListarMaterial,
  canMovimentarEstoque,
  canVerCustoEstoque,
  categoriaPadrao,
  nomeCategoria,
  formatValorAlteracao,
  filtrarProdutos,
  formatMedida,
  lerNumero,
  linhasDaPlanilha,
  linhasListaCompras,
  nomeDoSetor,
  precosDesatualizados,
  sinalMovimento,
  umMesAntes,
  variacaoPreco,
  faltasPorOrdem,
  type NecessidadeMaterial,
} from "./estoque-rules";
import { diasEntre } from "./paineis-rules";

const u = (...funcoes: string[]) => ({ funcoes });

describe("permissões do estoque", () => {
  it("só estoque, gestão e direção movimentam", () => {
    expect(canMovimentarEstoque(u("estoque"))).toBe(true);
    expect(canMovimentarEstoque(u("direcao"))).toBe(true);
    expect(canMovimentarEstoque(u("producao", "pcp"))).toBe(false);
    expect(canMovimentarEstoque(null)).toBe(false);
  });
  it("financeiro vê custo mas não movimenta; só gestão exclui lançamento", () => {
    expect(canVerCustoEstoque(u("financeiro"))).toBe(true);
    expect(canVerCustoEstoque(u("producao"))).toBe(false);
    expect(canExcluirMovimento(u("estoque"))).toBe(false);
    expect(canExcluirMovimento(u("gestor"))).toBe(true);
  });
});

describe("regras do estoque", () => {
  it("baixa e perda subtraem; ajuste mantém o sinal", () => {
    expect(sinalMovimento("Baixa", 3)).toBe(-3);
    expect(sinalMovimento("Perda", 1)).toBe(-1);
    expect(sinalMovimento("Devolução", 2)).toBe(2);
    expect(sinalMovimento("Ajuste", -4)).toBe(-4);
  });
  it("lê números no formato brasileiro", () => {
    expect(lerNumero("1.234,50")).toBe(1234.5);
    expect(lerNumero("R$ 12,5")).toBe(12.5);
    expect(lerNumero("0.10")).toBe(0.1);
    expect(lerNumero("")).toBeNull();
    expect(lerNumero("abc")).toBeNull();
  });
  it("nome do setor pelo prefixo", () => {
    expect(nomeDoSetor("06")).toBe("Insumos");
    expect(nomeDoSetor("99")).toBe("99");
  });
  it("busca ignora acento e filtra pelo setor do código", () => {
    const ps = [
      { nome: "Cola instantânea", codigo: "06.0001", setorNome: "Insumos", fornecedor: "Loja A" },
      { nome: "Lona 440g", codigo: "01.0001", setorNome: "Impressão", fornecedor: null },
    ];
    expect(filtrarProdutos(ps, "instantanea", "").map((p) => p.codigo)).toEqual(["06.0001"]);
    expect(filtrarProdutos(ps, "loja a", "").map((p) => p.codigo)).toEqual(["06.0001"]);
    expect(filtrarProdutos(ps, "", "01").map((p) => p.codigo)).toEqual(["01.0001"]);
  });
});

describe("planilha do estoque", () => {
  it("aceita cabeçalhos com acento e apelidos e descarta linhas sem produto", () => {
    const linhas = linhasDaPlanilha([
      { Código: "", Material: "Cola  rápida", Setor: "Insumos", Qtd: "1.234,5", Valor: "R$ 8,50" },
      { Código: "", Material: "", Setor: "", Qtd: "", Valor: "" },
    ]);
    expect(linhas).toEqual([
      {
        codigo: "",
        produto: "Cola rápida",
        setor: "Insumos",
        unidade: "",
        quantidade: "1234.5",
        custo: "8.5",
        fornecedor: "",
        lote: "",
        minimo: "",
        observacao: "",
        largura: "",
        comprimento: "",
        caracteristica: "",
      },
    ]);
  });
  it("exige a coluna produto", () => {
    expect(() => linhasDaPlanilha([{ codigo: "06.0001" }])).toThrow(/produto/);
  });
  it("planilha vazia não tem linhas", () => {
    expect(linhasDaPlanilha([])).toEqual([]);
  });
});

describe("lista de compras (0048)", () => {
  const base = {
    unidade: "m²",
    fornecedor: "Forn A",
    ultimoValor: 20,
    ultimoLote: "L1",
    saldo: 7,
    reservado: 9,
  };
  const previsao = [
    { ...base, codigo: "06.0001", nome: "Cola", falta: 0, faltaComMinimo: 3, ultimoValor: null },
    { ...base, codigo: "01.0001", nome: "Lona", falta: 2, faltaComMinimo: 3 },
    { ...base, codigo: "01.0002", nome: "Vinil", falta: 0, faltaComMinimo: 0 },
  ];
  it("só o que falta, em ordem de código", () => {
    expect(linhasListaCompras(previsao, false)).toEqual([
      {
        material: "Lona",
        codigo: "01.0001",
        fornecedor: "Forn A",
        ultimo_valor_pago: "20",
        lote: "L1",
        comprar: "2",
        unidade: "m²",
        saldo: "7",
        reservado: "9",
      },
    ]);
  });
  it("com o estoque mínimo entra quem fica abaixo dele; sem custo, valor vazio", () => {
    const linhas = linhasListaCompras(previsao, true);
    expect(linhas.map((l) => [l.codigo, l.comprar, l.ultimo_valor_pago])).toEqual([
      ["01.0001", "3", "20"],
      ["06.0001", "3", ""],
    ]);
  });
  it("quem monta a lista de material", () => {
    expect(canListarMaterial({ funcoes: ["projetos_especiais"] })).toBe(true);
    expect(canListarMaterial({ funcoes: ["comercial", "producao"] })).toBe(false);
  });
});

describe("alterações e preço desatualizado (0053)", () => {
  it("um mês antes respeita o fim do mês e a virada do ano", () => {
    expect(umMesAntes("2026-11-30")).toBe("2026-10-30");
    expect(umMesAntes("2026-03-31")).toBe("2026-02-28");
    expect(umMesAntes("2028-03-31")).toBe("2028-02-29");
    expect(umMesAntes("2027-01-15")).toBe("2026-12-15");
    expect(diasEntre("2026-10-30", "2026-11-30")).toBe(31);
  });
  it("separa vencidos (mais antigo primeiro) e sem preço, só ativos", () => {
    const p = (codigo: string, precoAtualizadoEm: string | null, ativo = true) => ({
      codigo,
      precoAtualizadoEm,
      ativo,
    });
    const r = precosDesatualizados(
      [
        p("06.0002", "2026-09-01"),
        p("06.0001", "2026-10-29"),
        p("06.0003", "2026-10-30"),
        p("06.0004", null),
        p("06.0005", "2026-01-01", false),
        p("06.0006", null, false),
      ],
      "2026-11-30",
    );
    expect(r.vencidos.map((x) => x.codigo)).toEqual(["06.0002", "06.0001"]);
    expect(r.semPreco.map((x) => x.codigo)).toEqual(["06.0004"]);
  });
  it("mostra os valores do registro e a variação do preço", () => {
    expect(formatValorAlteracao("valor_pago", "12.5000")).toMatch(/^R\$\s?12,50$/);
    expect(formatValorAlteracao("estoque_minimo", "3.000")).toBe("3");
    expect(formatValorAlteracao("fornecedor", null)).toBe("—");
    expect(formatValorAlteracao("nome", "Chapa")).toBe("Chapa");
    expect(variacaoPreco("40", "50")).toBe(25);
    expect(variacaoPreco(null, "50")).toBeNull();
    expect(variacaoPreco("0", "50")).toBeNull();
  });
});

describe("medidas e característica (0054)", () => {
  it("mostra largura x comprimento em metros", () => {
    expect(formatMedida(1.06, 65)).toBe("1,06 x 65 m");
    expect(formatMedida(1.06, null)).toBe("1,06 m");
    expect(formatMedida(null, 50)).toBe("50 m");
    expect(formatMedida(null, null)).toBeNull();
  });
  it("a busca acha pela característica e pela medida", () => {
    const p = {
      nome: "Lona",
      codigo: "01.0001",
      setorNome: "Impressão",
      fornecedor: null,
      largura: 1.06,
      comprimento: 65,
      caracteristica: "1000x1000",
    };
    expect(filtrarProdutos([p], "1000x1000", "")).toHaveLength(1);
    expect(filtrarProdutos([p], "1,06", "")).toHaveLength(1);
    expect(filtrarProdutos([p], "1,27", "")).toHaveLength(0);
  });
  it("a planilha lê largura, comprimento e característica", () => {
    const [l] = linhasDaPlanilha([
      { Produto: "Lona", Largura: "1,06", Metragem: "65", Característica: "1000x1000" },
    ]);
    expect([l?.largura, l?.comprimento, l?.caracteristica]).toEqual(["1.06", "65", "1000x1000"]);
  });
});

describe("categoria (0055)", () => {
  it("produto novo segue o setor", () => {
    expect(["01", "02", "05", "06", "07", "08", "09", "10"].map(categoriaPadrao)).toEqual([
      "materia_prima",
      "materia_prima",
      "materia_prima",
      "insumo",
      "ferramenta_epi",
      "ferramenta_epi",
      "insumo",
      "insumo",
    ]);
  });
  it("mostra o nome da divisão, também no registro de alterações", () => {
    expect(nomeCategoria("ferramenta_epi")).toBe("Ferramentas/EPI");
    expect(formatValorAlteracao("categoria", "materia_prima")).toBe("Matéria-prima");
    expect(formatValorAlteracao("categoria", null)).toBe("—");
  });
});

describe("falta de material por ordem", () => {
  const nec = (p: Partial<NecessidadeMaterial>): NecessidadeMaterial => ({
    ordemId: null,
    ordemNumero: null,
    vendaNumero: null,
    produtoId: "acm",
    codigo: "05.0001",
    produto: "ACM",
    unidade: "chapa",
    pendente: 0,
    dataPrevista: null,
    ...p,
  });
  it("quem entrega primeiro usa o saldo primeiro", () => {
    const f = faltasPorOrdem(
      [
        nec({ ordemId: "tarde", ordemNumero: 2, pendente: 4, dataPrevista: "2026-12-20" }),
        nec({ ordemId: "cedo", ordemNumero: 3, pendente: 3, dataPrevista: "2026-12-10" }),
        nec({ ordemId: "semData", ordemNumero: 1, pendente: 1 }),
        nec({ vendaNumero: 9, pendente: 5 }),
      ],
      new Map([["acm", 5]]),
    );
    expect(f.get("cedo")).toBeUndefined();
    expect(f.get("tarde")?.[0]).toMatchObject({ pendente: 4, falta: 2 });
    expect(f.get("semData")?.[0]).toMatchObject({ falta: 1 });
    expect([...f.keys()].sort()).toEqual(["semData", "tarde"]);
  });
  it("saldo negativo conta como zero e cada produto tem seu saldo", () => {
    const f = faltasPorOrdem(
      [
        nec({ ordemId: "o", pendente: 2, dataPrevista: "2026-12-10" }),
        nec({
          ordemId: "o",
          produtoId: "fita",
          codigo: "06.0001",
          pendente: 1,
          dataPrevista: "2026-12-10",
        }),
      ],
      new Map([
        ["acm", -3],
        ["fita", 1],
      ]),
    );
    expect(f.get("o")).toEqual([expect.objectContaining({ produtoId: "acm", falta: 2 })]);
  });
});
