import { useMemo, useState } from "react";
import { AlertTriangle, History, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/app/empty-state";
import { useAlteracoesEstoque } from "@/hooks/use-data";
import {
  CAMPOS_ALTERACAO,
  campoDePreco,
  diasEntre,
  formatCusto,
  formatValorAlteracao,
  localToday,
  precosDesatualizados,
  variacaoPreco,
  type AlteracaoEstoque,
  type ProdutoEstoque,
} from "@/lib/data";
import { formatDateOnly, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Variacao({ a }: { a: AlteracaoEstoque }) {
  if (!campoDePreco(a.campo)) return null;
  const v = variacaoPreco(a.valorAnterior, a.valorNovo);
  if (v === null || Math.abs(v) < 0.05) return null;
  return (
    <span
      className={cn(
        "ml-1 text-xs font-medium tabular-nums",
        v > 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400",
      )}
    >
      {v > 0 ? "+" : ""}
      {v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%
    </span>
  );
}

/**
 * Registro de alterações do estoque (0053): every change of a product, written by the database.
 * With `produtoId` it shows only that product (inside the product row), compact.
 */
export function AlteracoesEstoque({ produtoId }: { produtoId?: string }) {
  const alteracoes = useAlteracoesEstoque(produtoId);
  const [busca, setBusca] = useState("");
  const [soPrecos, setSoPrecos] = useState(!produtoId);
  const lista = useMemo(() => {
    const termo = semAcento(busca.trim());
    return (alteracoes.data ?? []).filter(
      (a) =>
        (!soPrecos || campoDePreco(a.campo)) &&
        (!termo ||
          semAcento(`${a.produtoNome} ${a.produtoCodigo} ${a.alteradoPorNome ?? ""}`).includes(
            termo,
          )),
    );
  }, [alteracoes.data, busca, soPrecos]);

  if (alteracoes.isPending) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (alteracoes.isError)
    return <p className="text-sm text-destructive">{alteracoes.error.message}</p>;

  if (produtoId) {
    const itens = (alteracoes.data ?? []).slice(0, 15);
    if (itens.length === 0) return null;
    return (
      <div>
        <p className="mb-1 text-xs font-medium text-muted-foreground">Histórico de alterações</p>
        <ul className="space-y-1 text-sm">
          {itens.map((a) => (
            <li key={a.id} className="flex flex-wrap gap-x-3">
              <span className="tabular-nums text-muted-foreground">
                {formatDateTime(a.createdAt)}
              </span>
              <span className="font-medium">{CAMPOS_ALTERACAO[a.campo] ?? a.campo}</span>
              {a.campo !== "criado" && a.campo !== "excluido" && (
                <span>
                  {formatValorAlteracao(a.campo, a.valorAnterior)} →{" "}
                  {formatValorAlteracao(a.campo, a.valorNovo)}
                  <Variacao a={a} />
                </span>
              )}
              {a.detalhe && <span className="text-muted-foreground">{a.detalhe}</span>}
              {a.alteradoPorNome && (
                <span className="text-muted-foreground">{a.alteradoPorNome}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
          <Input
            aria-label="Buscar alteração"
            className="pl-9"
            placeholder="Buscar por produto, código ou quem alterou…"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={soPrecos}
            onChange={(e) => setSoPrecos(e.target.checked)}
          />
          Só mudanças de preço
        </label>
      </div>
      {lista.length === 0 ? (
        <EmptyState
          icon={History}
          title="Nenhuma alteração"
          description={
            alteracoes.data?.length
              ? "Nada com esse filtro."
              : "As mudanças de produto e de preço aparecem aqui assim que acontecerem (migration 0053)."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">Quando</th>
                <th className="p-3 font-medium">Produto</th>
                <th className="p-3 font-medium">O que mudou</th>
                <th className="p-3 text-right font-medium">Antes</th>
                <th className="p-3 text-right font-medium">Depois</th>
                <th className="p-3 font-medium">Quem</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id} className="border-t align-top">
                  <td className="p-3 whitespace-nowrap tabular-nums">
                    {formatDateTime(a.createdAt)}
                  </td>
                  <td className="p-3">
                    <span className="font-medium">{a.produtoNome}</span>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {a.produtoCodigo}
                    </span>
                  </td>
                  <td className="p-3">
                    {CAMPOS_ALTERACAO[a.campo] ?? a.campo}
                    {a.detalhe && (
                      <span className="block text-xs text-muted-foreground">{a.detalhe}</span>
                    )}
                  </td>
                  <td className="p-3 text-right tabular-nums">
                    {a.campo === "criado" ? "" : formatValorAlteracao(a.campo, a.valorAnterior)}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap tabular-nums">
                    {a.campo === "excluido" ? "" : formatValorAlteracao(a.campo, a.valorNovo)}
                    <Variacao a={a} />
                  </td>
                  <td className="p-3">{a.alteradoPorNome ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(alteracoes.data?.length ?? 0) >= 500 && (
        <p className="text-xs text-muted-foreground">Mostrando as 500 alterações mais recentes.</p>
      )}
    </div>
  );
}

/**
 * Popup shown every time the stock page opens while there are active products whose price is
 * more than one month old (or that never had a price).
 */
export function AvisoPrecosDesatualizados({
  produtos,
  onClose,
}: {
  produtos: ProdutoEstoque[];
  onClose: () => void;
}) {
  const hoje = localToday();
  const { vencidos, semPreco } = precosDesatualizados(produtos, hoje);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-amber-500" />
            Preços para atualizar
          </DialogTitle>
          <DialogDescription>
            {vencidos.length > 0 &&
              `${vencidos.length} ${vencidos.length === 1 ? "produto está" : "produtos estão"} há mais de 1 mês sem atualizar o preço`}
            {vencidos.length > 0 && semPreco.length > 0 && " e "}
            {semPreco.length > 0 &&
              `${semPreco.length} ${semPreco.length === 1 ? "não tem" : "não têm"} preço nenhum`}
            . O preço se atualiza com uma Entrada com valor pago ou editando o preço de referência
            do produto.
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-6 flex-1 space-y-4 overflow-y-auto px-6">
          {vencidos.length > 0 && (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 font-medium">Produto</th>
                  <th className="py-2 text-right font-medium">Preço atual</th>
                  <th className="py-2 text-right font-medium">Atualizado em</th>
                </tr>
              </thead>
              <tbody>
                {vencidos.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-2 pr-2">
                      <span className="font-medium">{p.nome}</span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {p.codigo}
                      </span>
                    </td>
                    <td className="py-2 text-right whitespace-nowrap tabular-nums">
                      {formatCusto(p.custo)}
                    </td>
                    <td className="py-2 pl-2 text-right whitespace-nowrap tabular-nums">
                      {formatDateOnly(p.precoAtualizadoEm!)}
                      <span className="block text-xs text-muted-foreground">
                        há {diasEntre(p.precoAtualizadoEm!, hoje)} dias
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {semPreco.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-muted-foreground">Sem preço</p>
              <ul className="space-y-1 text-sm">
                {semPreco.map((p) => (
                  <li key={p.id} className="flex gap-3">
                    <span className="w-16 shrink-0 tabular-nums text-muted-foreground">
                      {p.codigo}
                    </span>
                    <span>{p.nome}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Entendi</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
