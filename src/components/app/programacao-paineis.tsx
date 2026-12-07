import { useMemo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Copy,
  MapPin,
  MessageCircle,
  Truck,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  ImagensButton,
  ImagensLinks,
  TOM,
  TOM_STATUS_PROGRAMACAO,
} from "@/components/app/operacao-ui";
import { useDataAction } from "@/hooks/use-data";
import {
  abreviarNome,
  agruparResumo,
  alocacaoDaLinha,
  detectarConflitos,
  idsComAlertaPendente,
  itemResumoDoServico,
  linhaDoServico,
  operacaoRepository,
  quantidadeServicosNoDia,
  STATUS_PROGRAMACAO,
  textoWhatsApp,
  type Conflito,
  type GrupoResumo,
  type ServicoProgramado,
  type StatusProgramacao,
} from "@/lib/data";
import { cn } from "@/lib/utils";

async function copiar(texto: string) {
  try {
    await navigator.clipboard.writeText(texto);
    toast.success("Texto copiado. Cole no WhatsApp.");
  } catch {
    toast.error("Não foi possível copiar automaticamente.");
  }
}

function abrirWhatsApp(texto: string) {
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, "_blank", "noopener,noreferrer");
}

/** The day's services by team, with the WhatsApp message (whole day or one team). */
export function ResumoDia({
  itens,
  data,
  podeMudarStatus,
}: {
  itens: ServicoProgramado[];
  data: string;
  podeMudarStatus: boolean;
}) {
  const run = useDataAction();
  const grupos = useMemo(() => agruparResumo(itens.map(itemResumoDoServico)), [itens]);
  const alocacoes = useMemo(() => itens.map((s) => alocacaoDaLinha(linhaDoServico(s))), [itens]);
  const conflitos = useMemo(() => detectarConflitos(alocacoes), [alocacoes]);
  const alertas = useMemo(() => idsComAlertaPendente(conflitos, alocacoes), [conflitos, alocacoes]);
  const total = grupos.reduce(
    (t, g) => ({ p: t.p + g.programados, c: t.c + g.concluidos, x: t.x + g.pendentes }),
    { p: 0, c: 0, x: 0 },
  );
  const textoDia = () => textoWhatsApp(data, grupos);
  const mudarStatus = (id: string, status: StatusProgramacao) =>
    void run(() => operacaoRepository.mudarStatusServico(id, status));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap gap-4 text-sm">
          <span className="flex items-center gap-1.5">
            <Clock3 className="size-4 text-primary" />
            <b>{total.p}</b> programados
          </span>
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="size-4 text-emerald-600" />
            <b>{total.c}</b> concluídos
          </span>
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="size-4 text-destructive" />
            <b>{total.x}</b> pendentes
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => void copiar(textoDia())}
            disabled={!grupos.length}
          >
            <Copy />
            Copiar dia completo
          </Button>
          <Button onClick={() => abrirWhatsApp(textoDia())} disabled={!grupos.length}>
            <MessageCircle />
            Enviar programação do dia
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        A mensagem completa reúne todos os setores e serviços do dia, por equipe, veículo e horário,
        com os links das imagens no Drive. Mande para qualquer pessoa.
      </p>
      {!grupos.length && (
        <div className="rounded-2xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
          Nenhum serviço programado para este dia.
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {grupos.map((g) => (
          <GrupoCard
            key={g.chave}
            grupo={g}
            data={data}
            alertas={alertas}
            conflitos={conflitos}
            podeMudarStatus={podeMudarStatus}
            onStatus={mudarStatus}
          />
        ))}
      </div>
    </div>
  );
}

function GrupoCard({
  grupo: g,
  data,
  alertas,
  conflitos,
  podeMudarStatus,
  onStatus,
}: {
  grupo: GrupoResumo;
  data: string;
  alertas: Set<string>;
  conflitos: Conflito[];
  podeMudarStatus: boolean;
  onStatus: (id: string, v: StatusProgramacao) => void;
}) {
  const texto = () => textoWhatsApp(data, [g]);
  const primeiro = g.itens[0];
  const titulo =
    [primeiro?.equipeNome, primeiro?.liderNome ? abreviarNome(primeiro.liderNome) : null]
      .filter(Boolean)
      .join(" / ") || g.titulo;
  return (
    <article className="min-w-0 rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 title={g.titulo} className="flex items-center gap-1.5 font-semibold">
            <UsersRound className="size-4 text-primary" />
            {titulo}
          </h3>
          {g.ajudantes.length > 0 && (
            <p title={g.ajudantes.join(", ")} className="mt-0.5 text-xs text-muted-foreground">
              Ajudantes: {g.ajudantes.map(abreviarNome).join(", ")}
            </p>
          )}
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
            <Truck className="size-3.5" />
            {g.veiculo ?? "Sem veículo"}
          </p>
        </div>
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" onClick={() => void copiar(texto())}>
            <Copy />
            Copiar
          </Button>
          <Button variant="outline" size="sm" onClick={() => abrirWhatsApp(texto())}>
            <MessageCircle />
            WhatsApp
          </Button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className={cn("rounded-full border px-2 py-0.5", TOM.primario)}>
          {g.programados} programado(s)
        </span>
        <span className={cn("rounded-full border px-2 py-0.5", TOM.sucesso)}>
          {g.concluidos} concluído(s)
        </span>
        <span className={cn("rounded-full border px-2 py-0.5", TOM.perigo)}>
          {g.pendentes} pendente(s)
        </span>
      </div>
      <ol className="mt-3">
        {g.itens.map((it, i) => {
          const noDia = quantidadeServicosNoDia(it.id, conflitos);
          return (
            <li
              key={it.id}
              className={cn(
                "my-2 flex items-start gap-3 rounded-lg border border-l-4 bg-background p-3 text-sm",
                TOM_STATUS_PROGRAMACAO[it.status],
                "text-foreground",
              )}
            >
              <span className="mt-0.5 w-5 text-xs text-muted-foreground">{i + 1}.</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                {it.horaInicio && (
                  <p className="text-xs font-semibold text-primary">{it.horaInicio.slice(0, 5)}</p>
                )}
                <p className="text-base leading-tight font-semibold">{it.cliente || it.servico}</p>
                <p>
                  {it.cliente ? [it.servico, it.produto].filter(Boolean).join(" · ") : it.produto}
                  {it.quantidade && it.quantidade !== 1
                    ? ` (${it.quantidade.toLocaleString("pt-BR")}x)`
                    : ""}
                  {alertas.has(it.id) && (
                    <span
                      className={cn(
                        "ml-2 inline-flex items-center gap-1 rounded border px-1.5 text-xs",
                        TOM.aviso,
                      )}
                    >
                      <AlertTriangle className="size-3" />
                      Recurso compartilhado
                    </span>
                  )}
                  {!alertas.has(it.id) && it.conflitoConfirmado && noDia > 1 && (
                    <span className="ml-2 rounded bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground">
                      {noDia} serviços no dia
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {it.setor}
                  {it.detalhamento ? ` · ${it.detalhamento}` : ""}
                </p>
                {it.observacao && (
                  <p className="text-xs text-muted-foreground">Observação: {it.observacao}</p>
                )}
                {it.local && (
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="size-3" />
                    {it.local}
                  </p>
                )}
                <ImagensLinks imagens={it.imagens} />
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <ImagensButton
                  entidade={it.origem === "agendamento" ? "agendamento" : "programacao"}
                  entidadeId={it.origem === "agendamento" ? it.id.slice(3) : it.id}
                  quantidade={it.imagens.length}
                />
                {it.origem === "agendamento" ? (
                  <span className={cn("rounded-md border px-2 py-1 text-xs", TOM.primario)}>
                    Agendamento
                  </span>
                ) : (
                  <select
                    aria-label="Situação do serviço"
                    className={cn(
                      "h-7 max-w-[8.5rem] rounded-md border px-1.5 text-xs",
                      TOM_STATUS_PROGRAMACAO[it.status],
                    )}
                    value={it.status}
                    disabled={!podeMudarStatus}
                    onChange={(e) => onStatus(it.id, e.target.value as StatusProgramacao)}
                  >
                    {STATUS_PROGRAMACAO.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </article>
  );
}
