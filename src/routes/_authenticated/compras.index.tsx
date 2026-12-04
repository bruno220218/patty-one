import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ClipboardList, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { CardGridSkeleton } from "@/components/app/card-grid-skeleton";
import { ClientePicker, TOM, selectClass } from "@/components/app/operacao-ui";
import { ProdutoPicker } from "@/components/app/estoque-produto-picker";
import {
  MotivoDialog,
  novoRascunho,
  PedidoCompraDialog,
  SolicitarMaterialDialog,
  StatusTag,
  TOM_PEDIDO_COMPRA,
  TOM_SOLICITACAO,
  dataCurta,
  type PedidoRascunho,
} from "@/components/app/compras-ui";
import {
  useCotacoesCompra,
  useCurrentUser,
  useDataAction,
  usePedidosCompra,
  useProdutosEstoque,
  useSolicitacoesCompra,
  useSugestoesCompra,
} from "@/hooks/use-data";
import {
  canMovimentarEstoque,
  canVerCustoEstoque,
  comprasRepository,
  formatCusto,
  formatQtd,
  lerNumero,
  localToday,
  PEDIDO_EM_ABERTO,
  type CotacaoCompra,
  type SolicitacaoCompra,
  type SugestaoCompra,
  type UrgenciaCompra,
} from "@/lib/data";
import { cn } from "@/lib/utils";

type Aba = "sugestoes" | "solicitacoes" | "pedidos" | "cotacoes";
const ABAS: Aba[] = ["sugestoes", "solicitacoes", "pedidos", "cotacoes"];

/**
 * Compras (0059, decisões de 04/12/2026): anyone asks for material; the Estoque sees what to buy
 * and until when (shortages per ordem and minimum stock, minus what's on the way), builds the
 * purchase order, Gestão/Direção approves, and the note's XML receives it.
 */
export const Route = createFileRoute("/_authenticated/compras/")({
  validateSearch: (s: Record<string, unknown>): { aba?: Aba } =>
    ABAS.includes(s["aba"] as Aba) ? { aba: s["aba"] as Aba } : {},
  head: () => ({
    meta: [{ title: "Compras — Patty One" }, { name: "robots", content: "noindex" }],
  }),
  component: ComprasPage,
});

type Dialogo =
  | { tipo: "solicitar"; produtoId?: string | null; quantidade?: number }
  | { tipo: "pedido"; rascunho: PedidoRascunho }
  | { tipo: "cotacao" }
  | null;

function ComprasPage() {
  const user = useCurrentUser().data;
  const comprador = canMovimentarEstoque(user);
  const verPedidos = comprador || canVerCustoEstoque(user);
  const { aba } = Route.useSearch();
  const navigate = useNavigate();
  const solicitacoes = useSolicitacoesCompra();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const abaAtual: Aba = aba ?? (comprador ? "sugestoes" : "solicitacoes");

  const criarPedido = (rascunho: Partial<PedidoRascunho>) =>
    setDialogo({ tipo: "pedido", rascunho: novoRascunho(rascunho) });

  return (
    <>
      <PageHeader
        title="Compras"
        description={
          comprador
            ? "O que falta comprar e até quando, os pedidos de material da equipe, os pedidos de compra e as cotações."
            : "Peça o material que precisa: o Estoque recebe o aviso e compra."
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant={comprador ? "outline" : "default"}
              onClick={() => setDialogo({ tipo: "solicitar" })}
            >
              <ClipboardList />
              Pedir material
            </Button>
            {comprador && (
              <Button onClick={() => criarPedido({})}>
                <ShoppingCart />
                Novo pedido de compra
              </Button>
            )}
          </div>
        }
      />

      {solicitacoes.isPending ? (
        <CardGridSkeleton />
      ) : solicitacoes.isError ? (
        <p className="text-sm text-destructive">{solicitacoes.error.message}</p>
      ) : solicitacoes.data === null ? (
        <EmptyState
          icon={ShoppingCart}
          title="Compras ainda não está ligado"
          description="Rode a migration 0059 no Supabase."
        />
      ) : (
        <Tabs
          value={abaAtual}
          onValueChange={(v) => void navigate({ to: "/compras", search: { aba: v as Aba } })}
        >
          <TabsList>
            {comprador && <TabsTrigger value="sugestoes">O que comprar</TabsTrigger>}
            <TabsTrigger value="solicitacoes">Pedidos de material</TabsTrigger>
            {verPedidos && <TabsTrigger value="pedidos">Pedidos de compra</TabsTrigger>}
            {verPedidos && <TabsTrigger value="cotacoes">Cotações</TabsTrigger>}
          </TabsList>
          {comprador && (
            <TabsContent value="sugestoes" className="mt-4">
              <Sugestoes
                onSolicitar={(s) =>
                  setDialogo({ tipo: "solicitar", produtoId: s.produtoId, quantidade: s.comprar })
                }
                onComprar={(lista) =>
                  criarPedido({
                    itens: lista.map((s) => ({
                      produtoId: s.produtoId,
                      quantidade: String(s.comprar).replace(".", ","),
                      valor: "",
                      especificacao: "",
                      ordemId: null,
                    })),
                  })
                }
              />
            </TabsContent>
          )}
          <TabsContent value="solicitacoes" className="mt-4">
            <Solicitacoes
              lista={solicitacoes.data}
              comprador={comprador}
              meuId={user?.id ?? null}
              onComprar={(lista) =>
                criarPedido({
                  solicitacoes: lista.map((s) => s.id),
                  itens: lista
                    .filter((s) => s.produtoId)
                    .map((s) => ({
                      produtoId: s.produtoId!,
                      quantidade: String(s.quantidade).replace(".", ","),
                      valor: "",
                      especificacao: s.observacao ?? "",
                      ordemId: s.ordemId,
                    })),
                  observacao: lista
                    .filter((s) => !s.produtoId)
                    .map((s) => `${s.descricao}: ${formatQtd(s.quantidade)} ${s.unidade}`)
                    .join("\n"),
                })
              }
            />
          </TabsContent>
          {verPedidos && (
            <TabsContent value="pedidos" className="mt-4">
              <Pedidos />
            </TabsContent>
          )}
          {verPedidos && (
            <TabsContent value="cotacoes" className="mt-4">
              <Cotacoes comprador={comprador} onNova={() => setDialogo({ tipo: "cotacao" })} />
            </TabsContent>
          )}
        </Tabs>
      )}

      {dialogo?.tipo === "solicitar" && (
        <SolicitarMaterialDialog
          inicial={{
            ...(dialogo.produtoId !== undefined ? { produtoId: dialogo.produtoId } : {}),
            ...(dialogo.quantidade !== undefined ? { quantidade: dialogo.quantidade } : {}),
          }}
          onClose={() => setDialogo(null)}
        />
      )}
      {dialogo?.tipo === "pedido" && (
        <PedidoCompraDialog
          inicial={dialogo.rascunho}
          onClose={() => setDialogo(null)}
          onSalvo={(id) => void navigate({ to: "/compras/$pedidoId", params: { pedidoId: id } })}
        />
      )}
      {dialogo?.tipo === "cotacao" && <CotacaoDialog onClose={() => setDialogo(null)} />}
    </>
  );
}

const Th = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => (
  <th className={cn("p-3 font-medium whitespace-nowrap", right && "text-right")}>{children}</th>
);
const Td = ({
  children,
  right,
  className,
}: {
  children?: React.ReactNode;
  right?: boolean;
  className?: string;
}) => (
  <td className={cn("p-3 align-top", right && "text-right tabular-nums", className)}>{children}</td>
);
function Tabela({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-sm">{children}</table>
    </div>
  );
}

// ---------- O que comprar ----------
const URGENCIA: Record<UrgenciaCompra, { texto: string; tom: string }> = {
  atrasada: { texto: "Compra atrasada", tom: TOM.perigo },
  urgente: { texto: "Comprar já", tom: TOM.aviso },
  no_prazo: { texto: "No prazo", tom: TOM.primario },
  minimo: { texto: "Estoque mínimo", tom: TOM.neutro },
};

function Sugestoes({
  onSolicitar,
  onComprar,
}: {
  onSolicitar: (s: SugestaoCompra) => void;
  onComprar: (lista: SugestaoCompra[]) => void;
}) {
  const q = useSugestoesCompra();
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  if (q.isPending) return <CardGridSkeleton />;
  if (q.isError) return <p className="text-sm text-destructive">{q.error.message}</p>;
  const lista = q.data ?? [];
  if (!lista.length)
    return (
      <EmptyState
        icon={ShoppingCart}
        title="Nada para comprar agora"
        description="O saldo e o que já foi comprado cobrem as ordens abertas e o estoque mínimo."
      />
    );
  const selecionados = lista.filter((s) => marcados.has(s.produtoId));
  const fornecedores = new Set(selecionados.map((s) => s.fornecedorId ?? ""));
  const contagem = (u: UrgenciaCompra) => lista.filter((s) => s.urgencia === u).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {(["atrasada", "urgente", "no_prazo", "minimo"] as const).map(
          (u) =>
            contagem(u) > 0 && (
              <StatusTag
                key={u}
                texto={`${URGENCIA[u].texto}: ${contagem(u)}`}
                tom={URGENCIA[u].tom}
              />
            ),
        )}
        <span className="ml-auto" />
        {selecionados.length > 0 && (
          <Button size="sm" onClick={() => onComprar(selecionados)}>
            <ShoppingCart />
            Pedido com {selecionados.length} {selecionados.length === 1 ? "item" : "itens"}
            {fornecedores.size > 1 && " (fornecedores diferentes)"}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        “Compre até” = data da ordem mais próxima menos o prazo do fornecedor (aprendido nos
        recebimentos; sem histórico, 7 dias). O que já tem pedido aprovado aparece como “a caminho”
        e não entra na conta.
      </p>
      <Tabela>
        <thead className="border-b bg-muted/40 text-left text-muted-foreground">
          <tr>
            <Th />
            <Th>Material</Th>
            <Th right>Comprar</Th>
            <Th>Para</Th>
            <Th>Compre até</Th>
            <Th>Fornecedor</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {lista.map((s) => (
            <tr key={s.produtoId} className="border-b last:border-0">
              <Td>
                <input
                  type="checkbox"
                  aria-label={`Selecionar ${s.nome}`}
                  checked={marcados.has(s.produtoId)}
                  onChange={(e) =>
                    setMarcados((m) => {
                      const n = new Set(m);
                      if (e.target.checked) n.add(s.produtoId);
                      else n.delete(s.produtoId);
                      return n;
                    })
                  }
                />
              </Td>
              <Td>
                <span className="text-muted-foreground tabular-nums">{s.codigo}</span> {s.nome}
                <div className="mt-1">
                  <StatusTag texto={URGENCIA[s.urgencia].texto} tom={URGENCIA[s.urgencia].tom} />
                </div>
              </Td>
              <Td right>
                <span className="font-semibold">
                  {formatQtd(s.comprar)} {s.unidade}
                </span>
                {s.aCaminho > 0 && (
                  <p className="text-xs text-muted-foreground">
                    +{formatQtd(s.aCaminho)} a caminho
                    {s.chegaEm && ` (${dataCurta(s.chegaEm)})`}
                  </p>
                )}
                {s.solicitado > 0 && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    {formatQtd(s.solicitado)} já pedido pela equipe
                  </p>
                )}
              </Td>
              <Td>
                {s.ordens.length ? (
                  <ul className="space-y-0.5">
                    {s.ordens.slice(0, 4).map((o, i) => (
                      <li key={i}>
                        Ordem nº {o.numero ?? "—"}
                        <span className="text-muted-foreground">
                          {" "}
                          · {formatQtd(o.falta)} · {dataCurta(o.dataPrevista)}
                        </span>
                      </li>
                    ))}
                    {s.ordens.length > 4 && (
                      <li className="text-muted-foreground">e mais {s.ordens.length - 4}</li>
                    )}
                  </ul>
                ) : (
                  <span className="text-muted-foreground">Repor o mínimo</span>
                )}
              </Td>
              <Td className={cn(s.urgencia === "atrasada" && "font-semibold text-destructive")}>
                {dataCurta(s.compreAte)}
              </Td>
              <Td>
                {s.fornecedor ?? <span className="text-muted-foreground">—</span>}
                <p className="text-xs text-muted-foreground">
                  prazo {s.prazoDias} {s.prazoDias === 1 ? "dia" : "dias"}
                  {s.prazoAprendido ? " (média)" : " (padrão)"}
                </p>
              </Td>
              <Td right>
                <Button size="sm" variant="outline" onClick={() => onSolicitar(s)}>
                  Gerar solicitação
                </Button>
              </Td>
            </tr>
          ))}
        </tbody>
      </Tabela>
    </div>
  );
}

// ---------- Pedidos de material ----------
function Solicitacoes({
  lista,
  comprador,
  meuId,
  onComprar,
}: {
  lista: SolicitacaoCompra[];
  comprador: boolean;
  meuId: string | null;
  onComprar: (lista: SolicitacaoCompra[]) => void;
}) {
  const run = useDataAction();
  const [filtro, setFiltro] = useState<"abertas" | "todas">("abertas");
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [cancelar, setCancelar] = useState<SolicitacaoCompra | null>(null);
  const visiveis = lista.filter(
    (s) => filtro === "todas" || s.status === "Aberta" || s.status === "Em compra",
  );
  const selecionadas = lista.filter((s) => marcados.has(s.id) && s.status === "Aberta");

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          className={cn(selectClass, "w-auto")}
          value={filtro}
          onChange={(e) => setFiltro(e.target.value as "abertas" | "todas")}
          aria-label="Filtro"
        >
          <option value="abertas">Abertas e em compra</option>
          <option value="todas">Todas</option>
        </select>
        <span className="ml-auto" />
        {comprador && selecionadas.length > 0 && (
          <Button size="sm" onClick={() => onComprar(selecionadas)}>
            <ShoppingCart />
            Pedido de compra com {selecionadas.length}
          </Button>
        )}
      </div>
      {!visiveis.length ? (
        <EmptyState
          icon={ClipboardList}
          title="Nenhum pedido de material"
          description="Quem precisar de material usa o botão “Pedir material”."
        />
      ) : (
        <Tabela>
          <thead className="border-b bg-muted/40 text-left text-muted-foreground">
            <tr>
              {comprador && <Th />}
              <Th>Nº</Th>
              <Th>Material</Th>
              <Th right>Qtd.</Th>
              <Th>Preciso até</Th>
              <Th>Ordem</Th>
              <Th>Quem pediu</Th>
              <Th>Situação</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {visiveis.map((s) => (
              <tr key={s.id} className="border-b last:border-0">
                {comprador && (
                  <Td>
                    {s.status === "Aberta" && (
                      <input
                        type="checkbox"
                        aria-label={`Selecionar nº ${s.numero}`}
                        checked={marcados.has(s.id)}
                        onChange={(e) =>
                          setMarcados((m) => {
                            const n = new Set(m);
                            if (e.target.checked) n.add(s.id);
                            else n.delete(s.id);
                            return n;
                          })
                        }
                      />
                    )}
                  </Td>
                )}
                <Td className="tabular-nums">{s.numero}</Td>
                <Td>
                  {s.codigo && (
                    <span className="text-muted-foreground tabular-nums">{s.codigo} </span>
                  )}
                  {s.material}
                  {!s.produtoId && (
                    <span className="ml-1 text-xs text-amber-700 dark:text-amber-400">
                      (fora do estoque)
                    </span>
                  )}
                  {s.observacao && <p className="text-xs text-muted-foreground">{s.observacao}</p>}
                  {s.motivoCancelamento && (
                    <p className="text-xs text-muted-foreground">
                      Cancelada: {s.motivoCancelamento}
                    </p>
                  )}
                </Td>
                <Td right>
                  {formatQtd(s.quantidade)} {s.unidade}
                </Td>
                <Td>{dataCurta(s.necessarioAte)}</Td>
                <Td>{s.ordemNumero ? `nº ${s.ordemNumero}` : "—"}</Td>
                <Td>
                  {s.solicitadoPorNome}
                  <p className="text-xs text-muted-foreground">
                    {dataCurta(s.createdAt.slice(0, 10))}
                  </p>
                </Td>
                <Td>
                  <StatusTag texto={s.status} tom={TOM_SOLICITACAO[s.status]} />
                  {s.pedidoId && s.pedidoNumero && (
                    <p className="mt-1 text-xs">
                      <Link
                        to="/compras/$pedidoId"
                        params={{ pedidoId: s.pedidoId }}
                        className="text-primary hover:underline"
                      >
                        Pedido de compra nº {s.pedidoNumero}
                      </Link>
                    </p>
                  )}
                </Td>
                <Td right>
                  {s.status === "Aberta" && (comprador || s.solicitadoPor === meuId) && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Cancelar pedido de material"
                      onClick={() => setCancelar(s)}
                    >
                      <X />
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Tabela>
      )}
      {cancelar && (
        <MotivoDialog
          titulo={`Cancelar o pedido de material nº ${cancelar.numero}`}
          descricao={`${cancelar.material}: ${formatQtd(cancelar.quantidade)} ${cancelar.unidade}`}
          botao="Cancelar pedido"
          onConfirmar={(m) =>
            run(() => comprasRepository.cancelarSolicitacao(cancelar.id, m), "Pedido cancelado")
          }
          onClose={() => setCancelar(null)}
        />
      )}
    </div>
  );
}

// ---------- Pedidos de compra ----------
function Pedidos() {
  const q = usePedidosCompra();
  const [filtro, setFiltro] = useState<"abertos" | "todos">("abertos");
  if (q.isPending) return <CardGridSkeleton />;
  if (q.isError) return <p className="text-sm text-destructive">{q.error.message}</p>;
  const lista = (q.data ?? []).filter(
    (p) => filtro === "todos" || PEDIDO_EM_ABERTO.includes(p.status),
  );
  const hoje = localToday();
  return (
    <div className="space-y-3">
      <select
        className={cn(selectClass, "w-auto")}
        value={filtro}
        onChange={(e) => setFiltro(e.target.value as "abertos" | "todos")}
        aria-label="Filtro"
      >
        <option value="abertos">Em aberto</option>
        <option value="todos">Todos</option>
      </select>
      {!lista.length ? (
        <EmptyState
          icon={ShoppingCart}
          title="Nenhum pedido de compra"
          description="Crie pela aba “O que comprar”, pelos pedidos de material ou pelo botão “Novo pedido de compra”."
        />
      ) : (
        <Tabela>
          <thead className="border-b bg-muted/40 text-left text-muted-foreground">
            <tr>
              <Th>Nº</Th>
              <Th>Fornecedor</Th>
              <Th right>Itens</Th>
              <Th right>Total</Th>
              <Th>Entrega</Th>
              <Th>Situação</Th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => {
              const atrasado =
                p.dataPrometida &&
                p.dataPrometida < hoje &&
                (p.status === "Enviado" || p.status === "Recebido parcial");
              return (
                <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                  <Td className="tabular-nums">
                    <Link
                      to="/compras/$pedidoId"
                      params={{ pedidoId: p.id }}
                      className="font-medium text-primary hover:underline"
                    >
                      {p.numero}
                    </Link>
                  </Td>
                  <Td>
                    {p.fornecedor}
                    <p className="text-xs text-muted-foreground">{p.criadoPorNome}</p>
                  </Td>
                  <Td right>
                    {p.itens}
                    {p.itensPendentes > 0 && p.status === "Recebido parcial" && (
                      <p className="text-xs text-muted-foreground">{p.itensPendentes} faltando</p>
                    )}
                  </Td>
                  <Td right>{formatCusto(p.total)}</Td>
                  <Td className={cn(atrasado && "font-semibold text-destructive")}>
                    {dataCurta(p.dataPrometida)}
                    {atrasado && <p className="text-xs">fornecedor atrasado</p>}
                  </Td>
                  <Td>
                    <StatusTag texto={p.status} tom={TOM_PEDIDO_COMPRA[p.status]} />
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Tabela>
      )}
    </div>
  );
}

// ---------- Cotações ----------
function Cotacoes({ comprador, onNova }: { comprador: boolean; onNova: () => void }) {
  const q = useCotacoesCompra();
  const dados = q.data;
  const run = useDataAction();
  const [busca, setBusca] = useState("");
  const grupos = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const m = new Map<string, CotacaoCompra[]>();
    for (const c of dados ?? []) {
      if (t && !`${c.codigo} ${c.produto} ${c.fornecedor}`.toLowerCase().includes(t)) continue;
      m.set(c.produtoId, [...(m.get(c.produtoId) ?? []), c]);
    }
    return [...m.values()].map((l) => [...l].sort((a, b) => a.valorUnitario - b.valorUnitario));
  }, [dados, busca]);
  if (q.isPending) return <CardGridSkeleton />;
  if (q.isError) return <p className="text-sm text-destructive">{q.error.message}</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input
          className="max-w-xs"
          placeholder="Buscar material ou fornecedor"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <span className="ml-auto" />
        {comprador && (
          <Button size="sm" onClick={onNova}>
            <Plus />
            Nova cotação
          </Button>
        )}
      </div>
      {!grupos.length ? (
        <EmptyState
          icon={ShoppingCart}
          title="Nenhuma cotação"
          description="Cotar é opcional: registre o preço de cada fornecedor para comparar na hora do pedido."
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {grupos.map((l) => (
            <div key={l[0]!.produtoId} className="rounded-xl border bg-card p-4">
              <p className="font-medium">
                <span className="text-muted-foreground tabular-nums">{l[0]!.codigo}</span>{" "}
                {l[0]!.produto}
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {l.map((c, i) => (
                  <li key={c.id} className="flex items-start justify-between gap-2">
                    <span className={cn(i === 0 && "font-semibold")}>
                      {c.fornecedor}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {dataCurta(c.data)}
                        {c.prazoDias !== null && ` · entrega em ${c.prazoDias} dias`}
                        {c.observacao && ` · ${c.observacao}`}
                      </span>
                    </span>
                    <span className="flex items-center gap-1 tabular-nums">
                      {formatCusto(c.valorUnitario)}/{c.unidade}
                      {comprador && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Excluir cotação"
                          onClick={() =>
                            void run(
                              () => comprasRepository.excluirCotacao(c.id),
                              "Cotação excluída",
                            )
                          }
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CotacaoDialog({ onClose }: { onClose: () => void }) {
  const run = useDataAction();
  const produtos = useProdutosEstoque().data ?? [];
  const [produtoId, setProdutoId] = useState("");
  const [fornecedor, setFornecedor] = useState<{ id: string; nome: string } | null>(null);
  const [fornecedorNome, setFornecedorNome] = useState("");
  const [valor, setValor] = useState("");
  const [prazo, setPrazo] = useState("");
  const [data, setData] = useState(localToday());
  const [observacao, setObservacao] = useState("");
  const vu = lerNumero(valor);
  const ok = !!produtoId && (fornecedor || fornecedorNome.trim()) && vu !== null && vu >= 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova cotação</DialogTitle>
          <DialogDescription>Preço de um fornecedor para um material.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <ProdutoPicker produtos={produtos} value={produtoId} onChange={setProdutoId} />
          <ClientePicker
            placeholder="Fornecedor nos cadastros…"
            value={fornecedor}
            onChange={setFornecedor}
          />
          {!fornecedor && (
            <Input
              placeholder="…ou escreva o nome do fornecedor"
              value={fornecedorNome}
              onChange={(e) => setFornecedorNome(e.target.value)}
            />
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="cot-valor">Valor unit. (R$)</Label>
              <Input
                id="cot-valor"
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cot-prazo">Entrega (dias)</Label>
              <Input
                id="cot-prazo"
                inputMode="numeric"
                value={prazo}
                onChange={(e) => setPrazo(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cot-data">Data</Label>
              <Input
                id="cot-data"
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </div>
          </div>
          <Textarea
            placeholder="Observação (frete, mínimo de compra…)"
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!ok}
            onClick={async () => {
              const r = await run(
                () =>
                  comprasRepository.salvarCotacao({
                    produtoId,
                    fornecedorId: fornecedor?.id ?? null,
                    fornecedorNome: fornecedor ? "" : fornecedorNome.trim(),
                    valorUnitario: vu ?? 0,
                    prazoDias: prazo.trim() ? Number(prazo) : null,
                    data,
                    observacao: observacao.trim(),
                  }),
                "Cotação registrada",
              );
              if (r !== undefined) onClose();
            }}
          >
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
