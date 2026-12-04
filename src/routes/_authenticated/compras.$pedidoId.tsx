import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  FileCode2,
  FileText,
  MessageCircle,
  Pencil,
  Send,
  ShoppingCart,
  Truck,
  Undo2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { CardGridSkeleton } from "@/components/app/card-grid-skeleton";
import { TOM } from "@/components/app/operacao-ui";
import { NotaXmlDialog } from "@/components/app/estoque-nota-xml";
import {
  MotivoDialog,
  novoRascunho,
  PedidoCompraDialog,
  StatusTag,
  TOM_PEDIDO_COMPRA,
  dataCurta,
} from "@/components/app/compras-ui";
import {
  useCurrentUser,
  useDataAction,
  useEmpresas,
  usePedidoCompra,
  useProdutosEstoque,
} from "@/hooks/use-data";
import {
  canAprovarCompra,
  canMovimentarEstoque,
  canVerCustoEstoque,
  comprasRepository,
  formatCusto,
  formatQtd,
  linkWhatsApp,
  mensagemPedidoCompra,
  podeReceber,
  textoParcelas,
} from "@/lib/data";
import { downloadPedidoCompraPdf } from "@/lib/pedido-compra-pdf";
import { cn } from "@/lib/utils";

/** One purchase order (0059): edit the draft, approve, send to the supplier, receive by XML. */
export const Route = createFileRoute("/_authenticated/compras/$pedidoId")({
  head: () => ({
    meta: [{ title: "Pedido de compra — Patty One" }, { name: "robots", content: "noindex" }],
  }),
  component: PedidoCompraPage,
});

type Dialogo = "editar" | "devolver" | "cancelar" | "receber" | null;

function PedidoCompraPage() {
  const { pedidoId } = Route.useParams();
  const user = useCurrentUser().data;
  const q = usePedidoCompra(pedidoId);
  const produtos = useProdutosEstoque().data ?? [];
  const empresas = useEmpresas().data ?? [];
  const run = useDataAction();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const comprador = canMovimentarEstoque(user);
  const aprovador = canAprovarCompra(user);

  if (q.isPending) return <CardGridSkeleton />;
  if (q.isError) return <p className="text-sm text-destructive">{q.error.message}</p>;
  if (!q.data)
    return (
      <EmptyState
        icon={ShoppingCart}
        title="Pedido de compra não encontrado"
        description="Ele não existe ou você não tem acesso aos pedidos de compra."
      />
    );
  const { pedido: p, itens } = q.data;
  const empresa = empresas.find((e) => e.id === p.empresaId)?.nome ?? null;
  const texto = mensagemPedidoCompra({
    numero: p.numero,
    empresa,
    fornecedor: p.fornecedor,
    dataPrometida: p.dataPrometida,
    parcelasDias: p.parcelasDias,
    observacao: p.observacao,
    itens,
  });
  const whats = linkWhatsApp(p.fornecedorTelefone, texto);
  const liberado = ["Aprovado", "Enviado", "Recebido parcial", "Recebido"].includes(p.status);
  const cancelavel =
    comprador &&
    !["Recebido parcial", "Recebido", "Cancelado"].includes(p.status) &&
    itens.every((i) => i.recebido === 0);

  return (
    <>
      <Link
        to="/compras"
        search={{ aba: "pedidos" }}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Compras
      </Link>
      <PageHeader
        title={`Pedido de compra nº ${p.numero}`}
        description={`${p.fornecedor} · criado por ${p.criadoPorNome || "—"} em ${dataCurta(p.createdAt.slice(0, 10))}`}
        action={
          <div className="flex flex-wrap gap-2">
            {comprador && p.status === "Rascunho" && (
              <>
                <Button variant="outline" onClick={() => setDialogo("editar")}>
                  <Pencil />
                  Editar
                </Button>
                <Button
                  onClick={() =>
                    void run(
                      () => comprasRepository.enviarAprovacao(p.id),
                      "Enviado para aprovação da Gestão/Direção",
                    )
                  }
                >
                  <Send />
                  Mandar para aprovação
                </Button>
              </>
            )}
            {aprovador && p.status === "Aguardando aprovação" && (
              <>
                <Button variant="outline" onClick={() => setDialogo("devolver")}>
                  <Undo2 />
                  Devolver
                </Button>
                <Button
                  onClick={() =>
                    void run(() => comprasRepository.decidir(p.id, true), "Pedido aprovado")
                  }
                >
                  <Check />
                  Aprovar
                </Button>
              </>
            )}
            {liberado && (
              <>
                {whats && (
                  <Button variant="outline" asChild>
                    <a href={whats} target="_blank" rel="noreferrer">
                      <MessageCircle />
                      WhatsApp
                    </a>
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(texto)
                      .then(() => toast.success("Texto do pedido copiado"))
                  }
                >
                  <Copy />
                  Copiar texto
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void downloadPedidoCompraPdf(p, itens, "/patty-logo.png")}
                >
                  <FileText />
                  PDF
                </Button>
              </>
            )}
            {comprador && p.status === "Aprovado" && (
              <Button
                variant="outline"
                onClick={() =>
                  void run(
                    () => comprasRepository.marcarEnviado(p.id),
                    "Marcado como enviado ao fornecedor",
                  )
                }
              >
                <Truck />
                Marquei como enviado
              </Button>
            )}
            {comprador && podeReceber(p.status) && (
              <Button onClick={() => setDialogo("receber")}>
                <FileCode2 />
                Receber pela nota (XML)
              </Button>
            )}
            {cancelavel && (
              <Button variant="ghost" onClick={() => setDialogo("cancelar")}>
                <X />
                Cancelar pedido
              </Button>
            )}
          </div>
        }
      />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StatusTag texto={p.status} tom={TOM_PEDIDO_COMPRA[p.status]} />
          {p.aprovadoPorNome && (
            <span className="text-muted-foreground">Aprovado por {p.aprovadoPorNome}</span>
          )}
          <span className="text-muted-foreground">
            Pagamento: {textoParcelas(p.parcelasDias)} · Entrega: {dataCurta(p.dataPrometida)}
            {empresa && ` · ${empresa}`}
          </span>
        </div>
        {p.status === "Rascunho" && p.motivoDevolucao && (
          <p
            className={cn("flex items-center gap-2 rounded-md border px-3 py-2 text-sm", TOM.aviso)}
          >
            <AlertTriangle className="size-4 shrink-0" />
            Devolvido para revisar: {p.motivoDevolucao}
          </p>
        )}
        {p.status === "Cancelado" && p.motivoCancelamento && (
          <p className={cn("rounded-md border px-3 py-2 text-sm", TOM.perigo)}>
            Cancelado: {p.motivoCancelamento}
          </p>
        )}
        {p.status === "Aprovado" && !whats && (
          <p className="text-sm text-muted-foreground">
            O cadastro do fornecedor não tem celular: copie o texto ou baixe o PDF.
          </p>
        )}

        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">Material</th>
                <th className="p-3 text-right font-medium">Qtd.</th>
                <th className="p-3 text-right font-medium">Valor unit.</th>
                <th className="p-3 text-right font-medium">Total</th>
                <th className="p-3 text-right font-medium">Recebido</th>
              </tr>
            </thead>
            <tbody>
              {itens.map((i) => (
                <tr key={i.id} className="border-b last:border-0">
                  <td className="p-3 align-top">
                    <span className="text-muted-foreground tabular-nums">{i.codigo}</span>{" "}
                    {i.produto}
                    {i.especificacao && (
                      <p className="text-xs text-muted-foreground">{i.especificacao}</p>
                    )}
                    {i.ordemNumero && (
                      <p className="text-xs text-muted-foreground">Ordem nº {i.ordemNumero}</p>
                    )}
                  </td>
                  <td className="p-3 text-right align-top tabular-nums">
                    {formatQtd(i.quantidade)} {i.unidade}
                  </td>
                  <td className="p-3 text-right align-top tabular-nums">
                    {formatCusto(i.valorUnitario)}
                  </td>
                  <td className="p-3 text-right align-top tabular-nums">
                    {formatCusto(i.quantidade * i.valorUnitario)}
                  </td>
                  <td
                    className={cn(
                      "p-3 text-right align-top tabular-nums",
                      i.recebido >= i.quantidade
                        ? "text-emerald-700 dark:text-emerald-400"
                        : i.recebido > 0 && "text-amber-700 dark:text-amber-400",
                    )}
                  >
                    {formatQtd(i.recebido)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/30 font-semibold">
                <td className="p-3" colSpan={3}>
                  Total
                </td>
                <td className="p-3 text-right tabular-nums">{formatCusto(p.total)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {p.observacao && (
          <p className="text-sm">
            <span className="font-medium">Observação:</span> {p.observacao}
          </p>
        )}
      </div>

      {dialogo === "editar" && (
        <PedidoCompraDialog
          inicial={novoRascunho({
            id: p.id,
            fornecedor: { id: p.fornecedorId, nome: p.fornecedor },
            empresaId: p.empresaId,
            dataPrometida: p.dataPrometida ?? "",
            parcelas: p.parcelasDias.join("/"),
            observacao: p.observacao ?? "",
            itens: itens.map((i) => ({
              produtoId: i.produtoId,
              quantidade: String(i.quantidade).replace(".", ","),
              valor: String(i.valorUnitario).replace(".", ","),
              especificacao: i.especificacao ?? "",
              ordemId: i.ordemId,
            })),
            solicitacoes: [],
          })}
          manterSolicitacoes
          onClose={() => setDialogo(null)}
        />
      )}
      {dialogo === "devolver" && (
        <MotivoDialog
          titulo="Devolver para o comprador revisar"
          descricao="O pedido volta para rascunho com o seu motivo."
          botao="Devolver"
          onConfirmar={(m) =>
            run(() => comprasRepository.decidir(p.id, false, m), "Pedido devolvido")
          }
          onClose={() => setDialogo(null)}
        />
      )}
      {dialogo === "cancelar" && (
        <MotivoDialog
          titulo={`Cancelar o pedido de compra nº ${p.numero}`}
          descricao="Os pedidos de material ligados voltam para a fila."
          botao="Cancelar pedido"
          onConfirmar={(m) =>
            run(() => comprasRepository.cancelarPedido(p.id, m), "Pedido cancelado")
          }
          onClose={() => setDialogo(null)}
        />
      )}
      {dialogo === "receber" && (
        <NotaXmlDialog
          produtos={produtos}
          verCusto={canVerCustoEstoque(user)}
          onClose={() => setDialogo(null)}
          pedido={{
            id: p.id,
            numero: p.numero,
            fornecedorId: p.fornecedorId,
            fornecedor: p.fornecedor,
            itens: itens.map((i) => ({
              produtoId: i.produtoId,
              produto: i.produto,
              unidade: i.unidade,
              pendente: Math.max(0, i.quantidade - i.recebido),
            })),
          }}
        />
      )}
    </>
  );
}
