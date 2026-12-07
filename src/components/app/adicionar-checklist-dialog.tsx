import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ChecklistsPicker } from "@/components/app/checklists-picker";
import { useChecklists } from "@/hooks/use-data";

/**
 * Gestão/PCP: acrescenta as tarefas de um ou mais checklists ao fim do projeto (0071). Vale
 * também para projeto com parâmetros fixos; a trava dele não muda.
 */
export function AdicionarChecklistDialog({
  open,
  onOpenChange,
  locked,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locked: boolean;
  /** Resolves to undefined when it failed (dialog stays open). */
  onConfirm: (checklistIds: string[]) => Promise<unknown>;
}) {
  const { data: checklists } = useChecklists();
  const [ids, setIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setIds([]);
  }, [open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ids.length) return;
    setSaving(true);
    const ok = await onConfirm(ids);
    setSaving(false);
    if (ok !== undefined) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-xl sm:max-w-md">
        <form onSubmit={submit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>Adicionar checklist</DialogTitle>
            <DialogDescription>
              As tarefas entram no fim do projeto, desmarcadas. As que já estão nele continuam como
              estão
              {locked ? " (o projeto segue com parâmetros fixos)" : ""}.
            </DialogDescription>
          </DialogHeader>
          <ChecklistsPicker
            checklists={checklists ?? []}
            value={ids}
            onChange={setIds}
            aviso="nenhum"
          />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving || !ids.length}>
              {saving ? "Adicionando…" : "Adicionar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
