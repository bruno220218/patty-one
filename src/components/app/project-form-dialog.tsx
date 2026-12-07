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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChecklistsPicker } from "@/components/app/checklists-picker";
import { Textarea } from "@/components/ui/textarea";
import {
  EMPTY_CLIENT_INFO,
  type Checklist,
  type NewProjectInput,
  type Project,
  type ProjectClientInfo,
  type ProjectInput,
} from "@/lib/data";

const LAMINATION_UNSET = "unset";
const laminationToValue = (v: boolean | null) => (v === null ? LAMINATION_UNSET : v ? "yes" : "no");
const valueToLamination = (v: string): boolean | null =>
  v === "yes" ? true : v === "no" ? false : null;

const TEXT_FIELDS: { key: Exclude<keyof ProjectClientInfo, "lamination">; label: string }[] = [
  { key: "serviceType", label: "Tipo de serviço" },
  { key: "ledColor", label: "Cor do LED" },
  { key: "paintColors", label: "Cores para pintura" },
  { key: "adhesiveType", label: "Tipo de adesivação" },
];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & (
  | {
      mode: "create";
      checklists: Checklist[];
      defaultChecklistId?: string | null;
      onSubmit: (input: NewProjectInput) => Promise<unknown>;
    }
  | {
      mode: "edit";
      project: Project;
      onSubmit: (input: ProjectInput) => Promise<unknown>;
    }
);

export function ProjectFormDialog(props: Props) {
  const { open, onOpenChange } = props;
  const [fontes, setFontes] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [clientInfo, setClientInfo] = useState<ProjectClientInfo>(EMPTY_CLIENT_INFO);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (props.mode === "edit") {
      setName(props.project.name);
      setDescription(props.project.description);
      setDueDate(props.project.dueDate ?? "");
      setClientInfo(props.project.clientInfo);
    } else {
      setFontes(props.defaultChecklistId ? [props.defaultChecklistId] : []);
      setName("");
      setDescription("");
      setDueDate("");
      setClientInfo(EMPTY_CLIENT_INFO);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Informe o nome do projeto.");
      return;
    }
    setSaving(true);
    const base = { name, description, dueDate: dueDate || null, clientInfo };
    const result =
      props.mode === "create"
        ? await props.onSubmit({ ...base, checklistIds: fontes })
        : await props.onSubmit(base);
    setSaving(false);
    if (result !== undefined) onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-xl sm:max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <DialogHeader>
            <DialogTitle>{props.mode === "create" ? "Novo projeto" : "Editar projeto"}</DialogTitle>
            <DialogDescription>
              {props.mode === "create"
                ? "As tarefas dos checklists marcados são copiadas para o projeto, todas desmarcadas."
                : "Altere os dados do projeto e as informações do cliente."}
            </DialogDescription>
          </DialogHeader>

          {props.mode === "create" && (
            <div className="space-y-2">
              <Label htmlFor="project-source">Checklists</Label>
              <ChecklistsPicker
                id="project-source"
                checklists={props.checklists}
                value={fontes}
                onChange={setFontes}
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="project-name">Nome do projeto *</Label>
            <Input
              id="project-name"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "project-name-error" : undefined}
            />
            {error && (
              <p id="project-name-error" className="text-xs font-medium text-destructive">
                {error}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="project-description">Descrição</Label>
            <Textarea
              id="project-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="project-due">Prazo (opcional)</Label>
            <Input
              id="project-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-10"
            />
          </div>

          <fieldset className="space-y-4 rounded-lg border p-4">
            <legend className="px-1 text-sm font-semibold">Informações do cliente</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {TEXT_FIELDS.map((field) => (
                <div key={field.key} className="space-y-2">
                  <Label htmlFor={`project-${field.key}`}>{field.label}</Label>
                  <Input
                    id={`project-${field.key}`}
                    value={clientInfo[field.key]}
                    onChange={(e) =>
                      setClientInfo((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="h-10"
                  />
                </div>
              ))}
              <div className="space-y-2">
                <Label htmlFor="project-lamination">Haverá laminação?</Label>
                <Select
                  value={laminationToValue(clientInfo.lamination)}
                  onValueChange={(v) =>
                    setClientInfo((prev) => ({ ...prev, lamination: valueToLamination(v) }))
                  }
                >
                  <SelectTrigger id="project-lamination" className="h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={LAMINATION_UNSET}>Não informado</SelectItem>
                    <SelectItem value="yes">Sim</SelectItem>
                    <SelectItem value="no">Não</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </fieldset>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {props.mode === "create" ? "Criar projeto" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
