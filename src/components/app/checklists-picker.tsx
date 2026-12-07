import { Lock } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import type { Checklist } from "@/lib/data";
import { pluralTasks } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Escolha de um ou mais checklists, na ordem em que são marcados (as tarefas entram nessa
 * ordem). Nenhum marcado = projeto vazio.
 */
export function ChecklistsPicker({
  checklists,
  value,
  onChange,
  id,
  aviso = "primeiro",
}: {
  checklists: Checklist[];
  value: string[];
  onChange: (ids: string[]) => void;
  id?: string;
  /** "primeiro": a trava vem do 1º marcado (criação); "nenhum": acrescentar não muda a trava. */
  aviso?: "primeiro" | "nenhum";
}) {
  const alternar = (cid: string) =>
    onChange(value.includes(cid) ? value.filter((v) => v !== cid) : [...value, cid]);
  const primeiro = checklists.find((c) => c.id === value[0]);
  const total = value.reduce(
    (n, cid) => n + (checklists.find((c) => c.id === cid)?.tasks.length ?? 0),
    0,
  );

  if (!checklists.length) {
    return (
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        Nenhum checklist cadastrado. Crie em Checklists.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <ul
        id={id}
        className="max-h-60 divide-y overflow-y-auto rounded-md border"
        aria-label="Checklists"
      >
        {checklists.map((c) => {
          const ordem = value.indexOf(c.id);
          const marcado = ordem >= 0;
          return (
            <li key={c.id}>
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50",
                  marcado && "bg-primary/5",
                )}
              >
                <Checkbox checked={marcado} onCheckedChange={() => alternar(c.id)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {pluralTasks(c.tasks.length)}
                    {c.fixedParams ? " · parâmetros fixos" : ""}
                  </span>
                </span>
                {marcado && value.length > 1 && (
                  <span
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
                    title="Ordem em que as tarefas entram"
                  >
                    {ordem + 1}
                  </span>
                )}
              </label>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        {value.length === 0
          ? aviso === "primeiro"
            ? "Nenhum marcado: projeto vazio. Marque um ou mais; as tarefas entram na ordem em que você marcar."
            : "Marque um ou mais; as tarefas entram no fim do projeto, na ordem em que você marcar."
          : `${value.length} ${value.length === 1 ? "checklist" : "checklists"} · ${pluralTasks(total)}.`}
      </p>
      {aviso === "primeiro" && primeiro?.fixedParams && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="h-3 w-3" />O primeiro checklist tem parâmetros fixos: as tarefas do
          projeto ficarão travadas (ainda dá para acrescentar outro checklist depois).
        </p>
      )}
    </div>
  );
}
