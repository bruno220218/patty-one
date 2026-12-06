import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Loader2, MessageCircle, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { selectClass } from "@/components/app/operacao-ui";
import {
  dataCurtaBR,
  gruposDoLink,
  linkEquipeRepository,
  mensagemDoLink,
  rotuloDiaQuadro,
  type ServicoProgramado,
} from "@/lib/data";
import { cn } from "@/lib/utils";

/**
 * Sends each team its day's link by WhatsApp. The links are made when the dialog opens, so
 * the WhatsApp buttons are plain links (iPhone blocks windows opened after a wait).
 */
export function EnviarEquipesDialog({
  servicos,
  dias,
  diaInicial,
  onFechar,
}: {
  servicos: ServicoProgramado[];
  dias: string[];
  diaInicial: string;
  onFechar: () => void;
}) {
  const [dia, setDia] = useState(diaInicial);
  const { grupos, semEquipe } = useMemo(() => gruposDoLink(servicos, dia), [servicos, dia]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [copiado, setCopiado] = useState("");

  useEffect(() => {
    let vivo = true;
    setErro("");
    setLinks({});
    if (!grupos.length) return;
    setCarregando(true);
    Promise.all(
      grupos.map(async (g) => [g.chave, await linkEquipeRepository.criar(dia, g)] as const),
    )
      .then((pares) => vivo && setLinks(Object.fromEntries(pares)))
      .catch((e: unknown) => vivo && setErro(e instanceof Error ? e.message : String(e)))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
    // grupos changes only with servicos/dia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dia, servicos]);

  const urlDe = (token: string) => `${window.location.origin}/equipe/${token}`;

  async function copiar(chave: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(chave);
      setTimeout(() => setCopiado((c) => (c === chave ? "" : c)), 2000);
    } catch {
      toast.error("Não foi possível copiar. Segure o link para copiar.");
    }
  }

  return (
    <Dialog open onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enviar às equipes</DialogTitle>
          <DialogDescription>
            Cada equipe recebe um link só com os serviços dela no dia. Abre no celular sem login,
            para marcar o andamento e mandar fotos. Vale até 4 dias depois.
          </DialogDescription>
        </DialogHeader>
        <select
          aria-label="Dia"
          className={cn(selectClass, "capitalize")}
          value={dia}
          onChange={(e) => setDia(e.target.value)}
        >
          {dias.map((d) => (
            <option key={d} value={d}>
              {rotuloDiaQuadro(d)}
            </option>
          ))}
        </select>

        {semEquipe > 0 && (
          <p className="flex items-start gap-2 rounded-md bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-900/30 dark:text-amber-100">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            {semEquipe === 1 ? "1 serviço está" : `${semEquipe} serviços estão`} sem equipe e sem
            líder neste dia, e não entra em nenhum link.
          </p>
        )}
        {erro && <p className="text-sm text-destructive">{erro}</p>}
        {!grupos.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Nenhum serviço com equipe neste dia.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {grupos.map((g) => {
              const token = links[g.chave];
              const url = token ? urlDe(token) : "";
              const texto = token ? mensagemDoLink(g.titulo, dataCurtaBR(dia), url, g.qtd) : "";
              return (
                <li key={g.chave} className="flex flex-wrap items-center gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{g.titulo}</p>
                    <p className="text-xs text-muted-foreground">
                      {g.setor} · {g.qtd === 1 ? "1 serviço" : `${g.qtd} serviços`}
                    </p>
                  </div>
                  {carregando || !token ? (
                    <Loader2
                      className={cn("size-4 animate-spin text-muted-foreground", erro && "hidden")}
                    />
                  ) : (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void copiar(g.chave, texto)}
                        aria-label={`Copiar o link de ${g.titulo}`}
                      >
                        {copiado === g.chave ? <Check /> : <Copy />}
                      </Button>
                      <Button
                        asChild
                        size="sm"
                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(texto)}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <MessageCircle /> WhatsApp
                        </a>
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
