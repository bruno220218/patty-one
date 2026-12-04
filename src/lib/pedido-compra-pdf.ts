import type { ItemPedidoCompra, PedidoCompra } from "@/lib/data/cloud-compras";
import { textoParcelas, totalItensCompra } from "@/lib/data/compras-rules";
import { dataBR } from "@/lib/data/producao-rules";

type RGB = [number, number, number];
const PRIMARY: RGB = [37, 101, 80];
const FOOT_BG: RGB = [241, 240, 236];
const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
const qtd = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

async function imagemDataUrl(url: string): Promise<string | null> {
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Pedido de compra (0059) in A4, same look as the proposta/pedido de venda PDF. */
export async function downloadPedidoCompraPdf(
  p: PedidoCompra,
  itens: ItemPedidoCompra[],
  logoUrl?: string,
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    logoUrl ? imagemDataUrl(logoUrl) : Promise.resolve(null),
  ]);
  const pdf = new jsPDF({ unit: "mm", format: "a4" });
  const lastY = () =>
    (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  if (logo) pdf.addImage(logo, "PNG", 14, 10, 22, 22);
  pdf
    .setFont("helvetica", "bold")
    .setFontSize(15)
    .setTextColor(...PRIMARY)
    .text(`Pedido de compra nº ${p.numero}`, 40, 18);
  pdf.setFont("helvetica", "normal").setFontSize(9).setTextColor(60);
  pdf.text(
    [
      `Emissão: ${dataBR(p.aprovadoEm ?? p.createdAt)}`,
      p.aprovadoPorNome ? `Aprovado por ${p.aprovadoPorNome}` : "",
    ].filter(Boolean),
    40,
    24,
  );

  autoTable(pdf, {
    startY: 38,
    theme: "plain",
    styles: { fontSize: 9, cellPadding: 1 },
    head: [[{ content: "Fornecedor", styles: { textColor: PRIMARY, fontStyle: "bold" } }]],
    body: [[p.fornecedor], ...(p.fornecedorTelefone ? [[p.fornecedorTelefone]] : [])],
  });

  autoTable(pdf, {
    startY: lastY() + 5,
    head: [["Código", "Material", "Qtd.", "Un.", "Valor unit.", "Total"]],
    body: itens.map((i) => [
      i.codigo,
      [i.produto, i.especificacao].filter(Boolean).join("\n"),
      qtd(i.quantidade),
      i.unidade,
      brl(i.valorUnitario),
      brl(Math.round(i.quantidade * i.valorUnitario * 100) / 100),
    ]),
    headStyles: { fillColor: PRIMARY, fontSize: 9 },
    styles: { fontSize: 9, valign: "top" },
    columnStyles: {
      0: { cellWidth: 20 },
      2: { halign: "right", cellWidth: 16 },
      3: { cellWidth: 12 },
      4: { halign: "right", cellWidth: 26 },
      5: { halign: "right", cellWidth: 26 },
    },
    foot: [["", "", "", "", "Total", brl(totalItensCompra(itens))]],
    footStyles: { fillColor: FOOT_BG, textColor: 30, halign: "right", fontStyle: "bold" },
  });

  let y = lastY() + 8;
  pdf.setFontSize(9).setTextColor(40);
  const blocos: [string, string | null][] = [
    ["Pagamento", textoParcelas(p.parcelasDias)],
    ["Entrega combinada", p.dataPrometida ? dataBR(p.dataPrometida) : null],
    ["Observações", p.observacao],
    ["Importante", "Coloque o número deste pedido na nota fiscal."],
  ];
  for (const [rotulo, valor] of blocos) {
    if (!valor) continue;
    const linhas = pdf.splitTextToSize(valor, 182) as string[];
    if (y + 6 + linhas.length * 4 > 285) {
      pdf.addPage();
      y = 15;
    }
    pdf.setFont("helvetica", "bold").text(rotulo, 14, y);
    pdf.setFont("helvetica", "normal").text(linhas, 14, y + 4.5);
    y += 8 + linhas.length * 4;
  }
  const forn = p.fornecedor.replace(/[^\p{L}\d]+/gu, "-");
  pdf.save(`Pedido-de-compra-${p.numero}-${forn}.pdf`);
}
