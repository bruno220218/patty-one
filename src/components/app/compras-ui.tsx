import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ClientePicker, TOM, selectClass } from "@/components/app/operacao-ui";
import { ProdutoPicker } from "@/components/app/estoque-produto-picker";
import {
  useCotacoesCompra,
  useDataAction,
  useEmpresas,
  useOrdens,
  useProdutosEstoque,
} from "@/hooks/use-data";
import {
  comprasRepository,
  formatCusto,
  formatQtd,
  lerNumero,
  lerParcelas,
  textoParcelas,
  totalItensCompra,
  type StatusPedidoCompra,
  type StatusSolicitacao,
} from "@/lib/data";
import { formatDateOnly } from "@/lib/format";
import { cn } from "@/lib/utils";

export const TOM_PEDIDO_COMPRA: Record<StatusPedidoCompra, string> = {
  Rascunho: TOM.neutro,
  "Aguardando aprovação": TOM.aviso,
  Aprovado: TOM.primario,
  Enviado: TOM.primario,
  "Recebido parcial": TOM.aviso,
  Recebido: TOM.sucesso,
  Cancelado: TOM.perigo,
};

export const TOM_SOLICITACAO: Record<StatusSolicitacao, string> = {
  Aberta: TOM.aviso,
  "Em compra": TOM.primario,
  Atendida: TOM.sucesso,
  Cancelada: TOM.neutro,
};

export function StatusTag({ texto, tom }: { texto: string; tom: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        tom,
      )}
    >
      {texto}
    </span>
  );
}

/** Asks a reason (devolver, cancelar) before running the action. */
export function MotivoDialog({
  titulo,
  descricao,
  botao,
  onConfirmar,
  onClose,
}: {
  titulo: string;
  descricao: string;
  botao: string;
  onConfirmar: (motivo: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao}</DialogDescription>
        </DialogHeader>
        <Textarea
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Motivo"
          autoFocus
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button
            disabled={!motivo.trim() || enviando}
            onClick={async () => {
              setEnviando(true);
              const ok = await onConfirmar(motivo.trim());
              setEnviando(false);
              if (ok !== undefined) onClose();
            }}
          >
            {botao}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Pedir material (qualquer pessoa aprovada) ----------
export function SolicitarMaterialDialog({
  inicial,
  onClose,
}: {
  inicial?: { produtoId?: string | null; quantidade?: number; ordemId?: string | null };
  onClose: () => void;
}) {
  const run = useDataAction();
  const produtos = useProdutosEstoque().data ?? [];
  const ordens = useOrdens({ tipo: "", status: "", busca: "" }).data?.ordens ?? [];
  const abertas = ordens.filter((o) => o.status !== "Concluída" && o.status !== "Cancelada");
  const [doEstoque, setDoEstoque] = useState(inicial?.produtoId !== null);
  const [produtoId, setProdutoId] = useState(inicial?.produtoId ?? "");
  const [descricao, setDescricao] = useState("");
  const [unidade, setUnidade] = useState("un");
  const [quantidade, setQuantidade] = useState(
    inicial?.quantidade ? String(inicial.quantidade).replace(".", ",") : "",
  );
  const [necessarioAte, setNecessarioAte] = useState("");
  const [ordemId, setOrdemId] = useState(inicial?.ordemId ?? "");
  const [observacao, setObservacao] = useState("");
  const [enviando, setEnviando] = useState(false);

  const qtd = lerNumero(quantidade);
  const produto = produtos.find((p) => p.id === produtoId);
  const ok = (qtd ?? 0) > 0 && (doEstoque ? !!produtoId : !!descricao.trim());

  async function enviar() {
    setEnviando(true);
    const r = await run(
      () =>
        comprasRepository.abrirSolicitacao({
          produtoId: doEstoque ? produtoId : null,
          descricao: doEstoque ? "" : descricao.trim(),
          quantidade: qtd ?? 0,
          unidade: doEstoque ? (produto?.unidade ?? "un") : unidade,
          necessarioAte: necessarioAte || null,
          ordemId: ordemId || null,
          observacao: observacao.trim(),
        }),
      "Pedido de material enviado ao Estoque",
    );
    setEnviando(false);
    if (r) onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Pedir material</DialogTitle>
          <DialogDescription>
            O Estoque recebe o aviso e coloca na compra. Diga a medida, a cor e o modelo certos:
            material errado é o que mais atrasa.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={doEstoque ? "default" : "outline"}
              onClick={() => setDoEstoque(true)}
            >
              Material do estoque
            </Button>
            <Button
              type="button"
              size="sm"
              variant={doEstoque ? "outline" : "default"}
              onClick={() => setDoEstoque(false)}
            >
              Outro (descrever)
            </Button>
          </div>
          {doEstoque ? (
            <ProdutoPicker produtos={produtos} value={produtoId} onChange={setProdutoId} />
          ) : (
            <div className="grid gap-2 sm:grid-cols-[1fr_7rem]">
              <Input
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="O que precisa (nome, medida, cor, modelo)"
              />
              <Input
                value={unidade}
                onChange={(e) => setUnidade(e.target.value)}
                placeholder="Unidade"
                aria-label="Unidade"
              />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sol-qtd">Quantidade{produto ? ` (${produto.unidade})` : ""}</Label>
              <Input
                id="sol-qtd"
                inputMode="decimal"
                value={quantidade}
                onChange={(e) => setQuantidade(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sol-data">Preciso até</Label>
              <Input
                id="sol-data"
                type="date"
                value={necessarioAte}
                onChange={(e) => setNecessarioAte(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sol-ordem">Para a ordem de produção (opcional)</Label>
            <select
              id="sol-ordem"
              className={selectClass}
              value={ordemId}
              onChange={(e) => setOrdemId(e.target.value)}
            >
              <option value="">Uso geral / estoque</option>
              {abertas.map((o) => (
                <option key={o.id} value={o.id}>
                  Ordem nº {o.numero} · {o.clienteNome || o.descricao}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sol-obs">Observação</Label>
            <Textarea
              id="sol-obs"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={!ok || enviando} onClick={enviar}>
            Pedir material
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Pedido de compra (rascunho) ----------
export interface ItemRascunho {
  produtoId: string;
  quantidade: string;
  valor: string;
  especificacao: string;
  ordemId: string | null;
}

export interface PedidoRascunho {
  id: string | null;
  fornecedor: { id: string; nome: string } | null;
  empresaId: string | null;
  dataPrometida: string;
  parcelas: string;
  observacao: string;
  itens: ItemRascunho[];
  solicitacoes: string[];
}

export const novoRascunho = (p: Partial<PedidoRascunho> = {}): PedidoRascunho => ({
  id: null,
  fornecedor: null,
  empresaId: null,
  dataPrometida: "",
  parcelas: "28",
  observacao: "",
  itens: [],
  solicitacoes: [],
  ...p,
});

const numTexto = (n: number | null | undefined) =>
  n === null || n === undefined ? "" : String(n).replace(".", ",");

/** Creates or edits a draft purchase order; returns the order id to the caller. */
export function PedidoCompraDialog({
  inicial,
  onClose,
  onSalvo,
  manterSolicitacoes = false,
}: {
  inicial: PedidoRascunho;
  onClose: () => void;
  onSalvo?: (id: string) => void;
  /** Editing: keep the solicitações already linked (don't send the list). */
  manterSolicitacoes?: boolean;
}) {
  const run = useDataAction();
  const produtos = useProdutosEstoque().data ?? [];
  const empresas = useEmpresas().data ?? [];
  const cotacoes = useCotacoesCompra().data;
  const [r, setR] = useState<PedidoRascunho>(() => ({
    ...inicial,
    itens: inicial.itens.map((i) => ({
      ...i,
      valor: i.valor || numTexto(produtos.find((p) => p.id === i.produtoId)?.custo),
    })),
  }));
  const [enviando, setEnviando] = useState(false);

  const melhorCotacao = useMemo(() => {
    const m = new Map<string, { valor: number; fornecedor: string }>();
    for (const c of cotacoes ?? []) {
      const atual = m.get(c.produtoId);
      if (!atual || c.valorUnitario < atual.valor)
        m.set(c.produtoId, { valor: c.valorUnitario, fornecedor: c.fornecedor });
    }
    return m;
  }, [cotacoes]);

  const parcelas = lerParcelas(r.parcelas);
  const itens = r.itens.map((i) => ({
    ...i,
    qtd: lerNumero(i.quantidade),
    vu: i.valor.trim() ? lerNumero(i.valor) : 0,
  }));
  const total = totalItensCompra(
    itens.map((i) => ({ quantidade: i.qtd ?? 0, valorUnitario: i.vu ?? 0 })),
  );
  const invalido =
    !r.fornecedor ||
    !parcelas ||
    itens.length === 0 ||
    itens.some((i) => !i.produtoId || !((i.qtd ?? 0) > 0) || i.vu === null || i.vu < 0);

  const mudarItem = (n: number, p: Partial<ItemRascunho>) =>
    setR((x) => ({ ...x, itens: x.itens.map((i, j) => (j === n ? { ...i, ...p } : i)) }));

  async function salvar() {
    if (invalido || !r.fornecedor || !parcelas) return;
    setEnviando(true);
    const id = await run(
      () =>
        comprasRepository.salvarPedido(r.id, {
          fornecedorId: r.fornecedor!.id,
          empresaId: r.empresaId,
          dataPrometida: r.dataPrometida || null,
          parcelasDias: parcelas,
          observacao: r.observacao.trim(),
          itens: itens.map((i) => ({
            produtoId: i.produtoId,
            quantidade: i.qtd ?? 0,
            valorUnitario: i.vu ?? 0,
            especificacao: i.especificacao.trim(),
            ordemId: i.ordemId,
          })),
          ...(manterSolicitacoes ? {} : { solicitacoes: r.solicitacoes }),
        }),
      r.id ? "Pedido de compra salvo" : "Pedido de compra criado (rascunho)",
    );
    setEnviando(false);
    if (id) {
      onSalvo?.(id);
      onClose();
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{r.id ? "Editar pedido de compra" : "Novo pedido de compra"}</DialogTitle>
          <DialogDescription>
            Fica em rascunho até você mandar para aprovação da Gestão/Direção.
            {r.solicitacoes.length > 0 &&
              ` ${r.solicitacoes.length} ${r.solicitacoes.length === 1 ? "solicitação fica" : "solicitações ficam"} “Em compra” neste pedido.`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Fornecedor</Label>
              <ClientePicker
                placeholder="Buscar fornecedor nos cadastros…"
                value={r.fornecedor}
                onChange={(f) => setR((x) => ({ ...x, fornecedor: f }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pc-empresa">Empresa que compra</Label>
              <select
                id="pc-empresa"
                className={selectClass}
                value={r.empresaId ?? ""}
                onChange={(e) => setR((x) => ({ ...x, empresaId: e.target.value || null }))}
              >
                <option value="">—</option>
                {empresas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pc-data">Entrega combinada</Label>
              <Input
                id="pc-data"
                type="date"
                value={r.dataPrometida}
                onChange={(e) => setR((x) => ({ ...x, dataPrometida: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pc-parcelas">Pagamento (dias após a nota)</Label>
              <Input
                id="pc-parcelas"
                value={r.parcelas}
                onChange={(e) => setR((x) => ({ ...x, parcelas: e.target.value }))}
                placeholder="28 · 30/60/90 · à vista"
                aria-invalid={!parcelas}
              />
              <p className={cn("text-xs", parcelas ? "text-muted-foreground" : "text-destructive")}>
                {parcelas ? textoParcelas(parcelas) : "Escreva os dias: 28, 30/60/90 ou à vista"}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Itens</Label>
            {r.itens.map((i, n) => {
              const prod = produtos.find((p) => p.id === i.produtoId);
              const cot = melhorCotacao.get(i.produtoId);
              return (
                <div key={n} className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <ProdutoPicker
                        produtos={produtos}
                        value={i.produtoId}
                        onChange={(id) =>
                          mudarItem(n, {
                            produtoId: id,
                            valor: i.valor || numTexto(produtos.find((p) => p.id === id)?.custo),
                          })
                        }
                      />
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Tirar item"
                      onClick={() =>
                        setR((x) => ({ ...x, itens: x.itens.filter((_, j) => j !== n) }))
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[8rem_9rem_1fr]">
                    <Input
                      inputMode="decimal"
                      value={i.quantidade}
                      onChange={(e) => mudarItem(n, { quantidade: e.target.value })}
                      placeholder={`Qtd.${prod ? ` (${prod.unidade})` : ""}`}
                      aria-label="Quantidade"
                    />
                    <Input
                      inputMode="decimal"
                      value={i.valor}
                      onChange={(e) => mudarItem(n, { valor: e.target.value })}
                      placeholder="Valor unit. R$"
                      aria-label="Valor unitário"
                    />
                    <Input
                      value={i.especificacao}
                      onChange={(e) => mudarItem(n, { especificacao: e.target.value })}
                      placeholder="Especificação (medida, cor, modelo)"
                      aria-label="Especificação"
                    />
                  </div>
                  {(prod?.custo || cot) && (
                    <p className="text-xs text-muted-foreground">
                      {prod?.custo ? `Último pago: ${formatCusto(prod.custo)}` : ""}
                      {prod?.custo && cot ? " · " : ""}
                      {cot ? `Melhor cotação: ${formatCusto(cot.valor)} (${cot.fornecedor})` : ""}
                    </p>
                  )}
                </div>
              );
            })}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setR((x) => ({
                  ...x,
                  itens: [
                    ...x.itens,
                    { produtoId: "", quantidade: "", valor: "", especificacao: "", ordemId: null },
                  ],
                }))
              }
            >
              <Plus />
              Item
            </Button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pc-obs">Observação para o fornecedor</Label>
            <Textarea
              id="pc-obs"
              value={r.observacao}
              onChange={(e) => setR((x) => ({ ...x, observacao: e.target.value }))}
            />
          </div>
        </div>

        <DialogFooter className="items-center gap-2">
          <span className="mr-auto text-sm font-medium">Total: {formatCusto(total)}</span>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button disabled={invalido || enviando} onClick={salvar}>
            Salvar rascunho
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export const dataCurta = (iso: string | null) => (iso ? formatDateOnly(iso) : "—");
export { formatQtd };
