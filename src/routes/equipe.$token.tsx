import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Play,
  Truck,
  Users,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { enviarComTicket } from "@/lib/drive-upload";
import { prepararUploadDriveLink } from "@/lib/data/drive-link.functions";
import {
  linkDoMapa,
  linkEquipeRepository,
  type ServicoDoLink,
  type StatusLink,
} from "@/lib/data/link-equipe";
import { cn } from "@/lib/utils";

/** Public page the PCP sends to a team by WhatsApp: that day's services, no login. */
export const Route = createFileRoute("/equipe/$token")({
  head: () => ({
    meta: [
      { title: "Programação da equipe — Patty One" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: EquipePage,
});

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(a ?? 0, (m ?? 1) - 1, d ?? 1);
  return `${DIAS[dt.getDay()]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

const hora = (h: string | null) => (h ? h.slice(0, 5) : "");

/** Big phone photos go smaller before the upload (mobile data); others go as they are. */
async function reduzirFoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < 1_500_000) return file;
  try {
    const img = await createImageBitmap(file);
    const escala = Math.min(1, 2000 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * escala);
    canvas.height = Math.round(img.height * escala);
    canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    const nome = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nome, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

function EquipePage() {
  const { token } = Route.useParams();
  const consulta = useQuery({
    queryKey: ["link-equipe", token],
    queryFn: () => linkEquipeRepository.ver(token),
    retry: false,
    refetchOnWindowFocus: true,
  });

  if (consulta.isPending) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Abrindo a programação…
      </div>
    );
  }
  if (consulta.isError) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <XCircle className="h-10 w-10 text-destructive" />
        <p className="font-medium">{consulta.error.message}</p>
        <p className="text-sm text-muted-foreground">
          Se o link é de hoje, confira se copiou ele inteiro.
        </p>
      </div>
    );
  }

  const p = consulta.data;
  const feitos = p.servicos.filter((s) => s.status === "Concluído").length;
  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-background pb-16">
      <header className="sticky top-0 z-10 border-b bg-background/95 px-4 py-3 backdrop-blur">
        <img src="/patty-logo.png" alt="Patty" className="mb-1 h-6" />
        <h1 className="text-lg font-semibold leading-tight">{p.titulo}</h1>
        <p className="text-sm text-muted-foreground">
          {dataPorExtenso(p.data)} · {feitos} de {p.servicos.length} concluído
          {p.servicos.length === 1 ? "" : "s"}
        </p>
      </header>
      <main className="space-y-3 p-3">
        {p.servicos.length === 0 && (
          <p className="rounded-lg border p-6 text-center text-muted-foreground">
            Nenhum serviço para este dia. Fale com o PCP.
          </p>
        )}
        {p.servicos.map((s) => (
          <CartaoServicoEquipe key={s.id} token={token} servico={s} />
        ))}
      </main>
    </div>
  );
}

const COR_STATUS: Record<string, string> = {
  Programado: "bg-muted text-foreground",
  "Em andamento": "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  Concluído: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  "Não realizado": "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100",
};

function CartaoServicoEquipe({ token, servico: s }: { token: string; servico: ServicoDoLink }) {
  const qc = useQueryClient();
  const [motivoAberto, setMotivoAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState<string | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const atualizar = () => qc.invalidateQueries({ queryKey: ["link-equipe", token] });

  const mudar = useMutation({
    mutationFn: (v: { status: StatusLink; motivo?: string }) =>
      linkEquipeRepository.status(token, s.id, v.status, v.motivo),
    onSuccess: (_d, v) => {
      toast.success(v.status === "Concluído" ? "Serviço concluído. Mande as fotos!" : v.status);
      setMotivoAberto(false);
      setMotivo("");
      void atualizar();
    },
    onError: (e) => toast.error(e.message),
  });

  async function enviarFotos(lista: FileList | null) {
    const files = Array.from(lista ?? []);
    if (!files.length) return;
    let ok = 0;
    try {
      for (const [i, original] of files.entries()) {
        setEnviando(`Enviando ${i + 1} de ${files.length}…`);
        const file = await reduzirFoto(original);
        const ticket = await prepararUploadDriveLink({
          data: {
            token,
            servicoId: s.id,
            nome: file.name || "foto.jpg",
            mime: file.type || "image/jpeg",
          },
        });
        const drive = await enviarComTicket(file, ticket);
        await linkEquipeRepository.anexar(token, s.id, {
          url: drive.url,
          nome: file.name || "foto.jpg",
          driveId: drive.id,
          tamanho: file.size,
        });
        ok++;
      }
      toast.success(ok === 1 ? "Foto enviada." : `${ok} fotos enviadas.`);
    } catch (e) {
      toast.error(
        `${ok ? `${ok} enviada(s). ` : ""}${e instanceof Error ? e.message : "Erro ao enviar."}`,
      );
    } finally {
      setEnviando(null);
      if (arquivo.current) arquivo.current.value = "";
      void atualizar();
    }
  }

  const mapa = linkDoMapa(s);
  const local = s.ponto
    ? [s.ponto.codigo, s.ponto.nome].filter(Boolean).join(" · ") +
      (s.ponto.endereco ? ` — ${s.ponto.endereco}` : "")
    : s.local;
  const horario = [hora(s.horaInicio), hora(s.horaFim)].filter(Boolean).join(" – ");
  const ocupado = mudar.isPending || enviando !== null;

  return (
    <article className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          {horario && (
            <p className="flex items-center gap-1 text-sm font-medium text-primary">
              <Clock className="h-4 w-4" /> {horario}
            </p>
          )}
          <h2 className="break-words text-base font-semibold leading-snug">
            {s.cliente || s.servico}
          </h2>
          {s.cliente && <p className="break-words text-sm">{s.servico}</p>}
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
            COR_STATUS[s.status] ?? COR_STATUS["Programado"],
          )}
        >
          {s.status}
        </span>
      </div>

      {(s.produto || s.quantidade) && (
        <p className="text-sm text-muted-foreground">
          {[s.produto, s.quantidade ? `Qtd. ${s.quantidade}` : ""].filter(Boolean).join(" · ")}
        </p>
      )}
      {s.detalhamento && (
        <p className="mt-1 whitespace-pre-line break-words text-sm">{s.detalhamento}</p>
      )}

      {local && (
        <p className="mt-2 flex items-start gap-1 break-words text-sm">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
          {mapa ? (
            <a href={mapa} target="_blank" rel="noreferrer" className="text-primary underline">
              {local}
            </a>
          ) : (
            local
          )}
        </p>
      )}
      {(s.lider || s.ajudantes.length > 0) && (
        <p className="mt-1 flex items-start gap-1 text-sm text-muted-foreground">
          <Users className="mt-0.5 h-4 w-4 shrink-0" />
          {[s.lider, ...s.ajudantes].filter(Boolean).join(", ")}
        </p>
      )}
      {s.veiculo && (
        <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
          <Truck className="h-4 w-4 shrink-0" /> {s.veiculo}
        </p>
      )}
      {s.observacao && (
        <p className="mt-2 whitespace-pre-line break-words rounded-md bg-muted p-2 text-xs">
          {s.observacao}
        </p>
      )}

      {s.fotos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {s.fotos.map((f, i) => (
            <a
              key={f.url + i}
              href={f.url}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border px-2 py-1 text-xs text-primary underline"
            >
              Foto {i + 1}
            </a>
          ))}
        </div>
      )}

      {motivoAberto ? (
        <div className="mt-3 space-y-2">
          <Textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Por que não deu para fazer? (ex.: chuva, cliente fechado)"
            rows={3}
            autoFocus
          />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setMotivoAberto(false)} disabled={ocupado}>
              Voltar
            </Button>
            <Button
              variant="destructive"
              disabled={ocupado || !motivo.trim()}
              onClick={() => mudar.mutate({ status: "Não realizado", motivo: motivo.trim() })}
            >
              Confirmar
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {s.status !== "Em andamento" && s.status !== "Concluído" && (
            <Button
              variant="outline"
              className="h-11"
              disabled={ocupado}
              onClick={() => mudar.mutate({ status: "Em andamento" })}
            >
              <Play className="mr-1 h-4 w-4" /> Iniciar
            </Button>
          )}
          {s.status !== "Concluído" && (
            <Button
              className="h-11 bg-emerald-600 text-white hover:bg-emerald-700"
              disabled={ocupado}
              onClick={() => mudar.mutate({ status: "Concluído" })}
            >
              <CheckCircle2 className="mr-1 h-4 w-4" /> Concluído
            </Button>
          )}
          <Button
            variant="secondary"
            className="h-11"
            disabled={ocupado}
            onClick={() => arquivo.current?.click()}
          >
            {enviando ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Camera className="mr-1 h-4 w-4" />
            )}
            {enviando ?? "Enviar fotos"}
          </Button>
          {s.status !== "Concluído" && s.status !== "Não realizado" && (
            <Button
              variant="ghost"
              className="h-11 text-destructive"
              disabled={ocupado}
              onClick={() => setMotivoAberto(true)}
            >
              <XCircle className="mr-1 h-4 w-4" /> Não deu
            </Button>
          )}
          <input
            ref={arquivo}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => void enviarFotos(e.target.files)}
          />
        </div>
      )}
    </article>
  );
}
