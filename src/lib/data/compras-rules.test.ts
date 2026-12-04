import { describe, expect, it } from "vitest";
import {
  lerParcelas,
  linkWhatsApp,
  mensagemPedidoCompra,
  sugestoesCompra,
  textoParcelas,
  totalItensCompra,
  type ProdutoParaSugestao,
} from "./compras-rules";
import { faltasPorOrdem, type FaltaDaOrdem } from "./estoque-rules";

describe("parcelas", () => {
  it("lê os jeitos comuns de escrever", () => {
    expect(lerParcelas("28")).toEqual([28]);
    expect(lerParcelas("30/60/90")).toEqual([30, 60, 90]);
    expect(lerParcelas("30 60 dias")).toEqual([30, 60]);
    expect(lerParcelas("à vista")).toEqual([0]);
    expect(lerParcelas("")).toBeNull();
    expect(lerParcelas("30/x")).toBeNull();
    expect(lerParcelas("400")).toBeNull();
  });
  it("escreve de volta", () => {
    expect(textoParcelas([0])).toBe("À vista");
    expect(textoParcelas([28])).toBe("28 dias");
    expect(textoParcelas([30, 60])).toBe("30/60 dias");
  });
});

describe("mensagem do pedido", () => {
  const itens = [
    { codigo: "06.0001", produto: "Lona", unidade: "m²", quantidade: 50, valorUnitario: 5.5 },
    {
      codigo: "06.0002",
      produto: "Cola",
      unidade: "un",
      quantidade: 10,
      valorUnitario: 3.5,
      especificacao: "Tubo de 20 g",
    },
  ];
  it("soma o total", () => expect(totalItensCompra(itens)).toBe(310));
  it("monta o texto com itens, total, pagamento e entrega", () => {
    const t = mensagemPedidoCompra({
      numero: 7,
      empresa: "Patty Painéis",
      fornecedor: "Fornecedor X",
      dataPrometida: "2026-12-10",
      parcelasDias: [28, 56],
      observacao: null,
      itens,
    });
    expect(t).toContain("*Pedido de compra nº 7* · Patty Painéis");
    expect(t).toContain("1. Lona — 50 m²");
    expect(t).toContain("   Tubo de 20 g");
    expect(t).toMatch(/Total: R\$\s310,00/);
    expect(t).toContain("Pagamento: 28/56 dias");
    expect(t).toContain("Entrega combinada: 10/12/2026");
  });
  it("link do WhatsApp com 55", () => {
    expect(linkWhatsApp("(31) 99999-0000", "oi")).toBe("https://wa.me/5531999990000?text=oi");
    expect(linkWhatsApp("123", "oi")).toBeNull();
    expect(linkWhatsApp(null, "oi")).toBeNull();
  });
});

describe("falta por ordem com compras a caminho", () => {
  it("o comprado cobre as faltas na ordem das datas", () => {
    const n = (ordemId: string, dataPrevista: string, pendente: number) => ({
      ordemId,
      ordemNumero: Number(ordemId.slice(1)),
      vendaNumero: null,
      produtoId: "lona",
      codigo: "06.0001",
      produto: "Lona",
      unidade: "m²",
      pendente,
      dataPrevista,
    });
    const f = faltasPorOrdem(
      [n("o2", "2026-12-20", 10), n("o1", "2026-12-10", 10)],
      new Map([["lona", 5]]),
      new Map([["lona", { quantidade: 8, chegaEm: "2026-12-08" }]]),
    );
    expect(f.get("o1")?.[0]).toMatchObject({ falta: 5, aCaminho: 5, chegaEm: "2026-12-08" });
    expect(f.get("o2")?.[0]).toMatchObject({ falta: 10, aCaminho: 3, ordemNumero: 2 });
  });
});

describe("sugestões de compra", () => {
  const produto = (p: Partial<ProdutoParaSugestao> & { id: string }): ProdutoParaSugestao => ({
    codigo: p.id,
    nome: p.id,
    unidade: "un",
    fornecedorId: "f1",
    fornecedor: "F1",
    saldo: 0,
    estoqueMinimo: null,
    faltaComMinimo: 0,
    ...p,
  });
  const falta = (f: Partial<FaltaDaOrdem> & { produtoId: string }): FaltaDaOrdem => ({
    codigo: f.produtoId,
    produto: f.produtoId,
    unidade: "un",
    pendente: 10,
    falta: 10,
    aCaminho: 0,
    chegaEm: null,
    dataPrevista: null,
    ordemNumero: 1,
    ...f,
  });

  it("calcula compre até pelo prazo aprendido e marca a urgência", () => {
    const s = sugestoesCompra({
      hoje: "2026-12-04",
      produtos: [
        produto({ id: "a", faltaComMinimo: 10 }),
        produto({ id: "b", faltaComMinimo: 4, fornecedorId: "f2" }),
        produto({ id: "c", faltaComMinimo: 3 }),
        produto({ id: "d", faltaComMinimo: 5 }),
      ],
      faltas: [
        falta({ produtoId: "a", dataPrevista: "2026-12-20", ordemNumero: 9 }),
        falta({ produtoId: "b", falta: 4, dataPrevista: "2026-12-08" }),
        falta({ produtoId: "d", falta: 5, aCaminho: 5, dataPrevista: "2026-12-05" }),
      ],
      aCaminho: new Map([["d", { quantidade: 5, chegaEm: "2026-12-05" }]]),
      prazoPorFornecedor: new Map([["f2", 5.2]]),
      solicitadoPorProduto: new Map([["a", 2]]),
    });
    expect(s.map((x) => [x.produtoId, x.urgencia, x.compreAte])).toEqual([
      ["b", "atrasada", "2026-12-02"],
      ["a", "no_prazo", "2026-12-13"],
      ["c", "minimo", null],
    ]);
    expect(s[0]).toMatchObject({ prazoDias: 6, prazoAprendido: true });
    expect(s[1]).toMatchObject({ prazoDias: 7, prazoAprendido: false, solicitado: 2, comprar: 10 });
    expect(s[1]!.ordens).toEqual([{ numero: 9, dataPrevista: "2026-12-20", falta: 10 }]);
  });
});
