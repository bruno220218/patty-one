import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ExternalLink, Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TOM } from "@/components/app/operacao-ui";
import {
  dataCurtaBR,
  operacaoRepository,
  type LiberacaoAProgramar,
  type LiberacaoFeita,
} from "@/lib/data";
import { cn } from "@/lib/utils";

const quando = (iso: string) => (iso ? dataCurtaBR(iso.slice(0, 10)) : "");

/**
 * Liberações that left "A programar" (marked "Já foi feita" or every service Concluído), to bring
 * them back to the production line: "Voltar para A programar" removes the mark; "Programar"
 * opens the Programar dialog with the liberação (after removing the mark, if it has one).
 */
export function LiberacoesFeitasDialog({
  onProgramar,
  onFechar,
}: {
  onProgramar: (lib: LiberacaoAProgramar) => void;
  onFechar: () => void;
}) {
  const qc = useQueryClient();
  const consulta = useQuery({
    queryKey: ["operacao", "liberacoes-feitas"],
    queryFn: () => operacaoRepository.liberacoesFeitas(),
  });
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState("");

  const lista = (consulta.data ?? []).filter((l) => {
    const t = busca.trim().toLowerCase();
    return !t || `${l.numero} ${l.cliente} ${l.servicos}`.toLowerCase().includes(t);
  });

  async function voltar(l: LiberacaoFeita, programar: boolean) {
    setOcupado(l.id);
    try {
      if (l.origem === "ja_feita") await operacaoRepository.dispensarLiberacao(l.id, true);
      await qc.invalidateQueries({ queryKey: ["operacao"] });
      if (programar) onProgramar(l);
      else toast.success(`Liberação nº ${l.numero} voltou para A programar.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Algo deu errado. Tente novamente.");
    } finally {
      setOcupado("");
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && !ocupado && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Liberações feitas</DialogTitle>
          <DialogDescription>
            Saíram de “A programar” porque foram marcadas “Já foi feita” ou porque os serviços delas
            foram concluídos (últimos 120 dias). Volte com elas se ainda há trabalho.
          </DialogDescription>
        </DialogHeader>
        <Input
          placeholder="Buscar por número, cliente ou serviço"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        {consulta.isPending ? (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando…
          </p>
        ) : consulta.isError ? (
          <p className="text-sm text-destructive">{consulta.error.message}</p>
        ) : !lista.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {busca ? "Nada encontrado." : "Nenhuma liberação feita por aqui."}
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {lista.map((l) => (
              <li key={l.id} className="space-y-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium break-words">
                      Lib. {l.numero} · {l.cliente || "Sem cliente"}
                    </p>
                    {l.servicos && (
                      <p className="line-clamp-2 text-xs text-muted-foreground">{l.servicos}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {l.origem === "ja_feita"
                        ? `Marcada em ${quando(l.quando)}${l.por ? ` por ${l.por}` : ""}`
                        : `Último serviço concluído em ${quando(l.quando)}`}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn("shrink-0", l.origem === "ja_feita" ? TOM.aviso : TOM.sucesso)}
                  >
                    {l.origem === "ja_feita" ? "Já foi feita" : "Concluída"}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  {l.origem === "ja_feita" && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={Boolean(ocupado)}
                      onClick={() => void voltar(l, false)}
                    >
                      {ocupado === l.id ? <Loader2 className="animate-spin" /> : <Undo2 />}
                      Voltar para A programar
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={Boolean(ocupado)}
                    onClick={() => void voltar(l, true)}
                  >
                    <CalendarPlus />
                    {l.origem === "ja_feita" ? "Programar" : "Programar de novo"}
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link to="/liberacoes/$liberacaoId" params={{ liberacaoId: l.id }}>
                      <ExternalLink />
                      Abrir
                    </Link>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
