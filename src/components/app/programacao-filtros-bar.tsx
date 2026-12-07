import { Building2, Search, Truck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  FILTROS_PROGRAMACAO_PADRAO,
  STATUS_PROGRAMACAO,
  temFiltroProgramacao,
  type FiltrosProgramacao,
  type PrazoFiltro,
  type TipoProgramacao,
} from "@/lib/data";

const PRAZO_OPCOES: { value: PrazoFiltro; label: string }[] = [
  { value: "todos", label: "Qualquer prazo" },
  { value: "atrasados", label: "Atrasados" },
  { value: "7dias", label: "Próximos 7 dias" },
  { value: "30dias", label: "Próximos 30 dias" },
  { value: "sem_prazo", label: "Sem prazo" },
];

const TODAS = "todas";

/** Filtros da Programação de serviços, no mesmo jeito dos filtros da tela de Projetos. */
export function ProgramacaoFiltrosBar({
  filtros,
  onChange,
  mostrados,
  total,
}: {
  filtros: FiltrosProgramacao;
  onChange: (proximo: FiltrosProgramacao) => void;
  mostrados: number;
  total: number;
}) {
  const set = <K extends keyof FiltrosProgramacao>(k: K, v: FiltrosProgramacao[K]) =>
    onChange({ ...filtros, [k]: v });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filtros.busca}
            onChange={(e) => set("busca", e.target.value)}
            placeholder="Buscar cliente, serviço, local, equipe ou OP…"
            aria-label="Buscar na programação"
            className="h-9 pl-9 pr-8"
          />
          {filtros.busca && (
            <button
              type="button"
              onClick={() => set("busca", "")}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <Select value={filtros.prazo} onValueChange={(v) => set("prazo", v as PrazoFiltro)}>
          <SelectTrigger className="h-9 w-[11rem]" aria-label="Filtrar por prazo do cliente">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PRAZO_OPCOES.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={filtros.situacao || TODAS}
          onValueChange={(v) => set("situacao", v === TODAS ? "" : v)}
        >
          <SelectTrigger className="h-9 w-[11rem]" aria-label="Filtrar por situação do serviço">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODAS}>Qualquer situação</SelectItem>
            {STATUS_PROGRAMACAO.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <ToggleGroup
          type="single"
          variant="outline"
          value={filtros.tipo === "todas" ? "" : filtros.tipo}
          onValueChange={(v) => set("tipo", (v || "todas") as TipoProgramacao)}
          aria-label="Programação interna ou externa"
          className="shrink-0"
        >
          <ToggleGroupItem
            value="interna"
            aria-label="Programação interna"
            title="Serviços na empresa (todos os setores menos o Externo)"
            className="h-9 gap-1.5 px-3"
          >
            <Building2 className="h-4 w-4" />
            Programação interna
          </ToggleGroupItem>
          <ToggleGroupItem
            value="externa"
            aria-label="Programação externa"
            title="Serviços do setor Externa (instalação e colagem)"
            className="h-9 gap-1.5 px-3"
          >
            <Truck className="h-4 w-4" />
            Programação externa
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {temFiltroProgramacao(filtros) && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            {mostrados} de {total} {total === 1 ? "serviço" : "serviços"} na semana
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => onChange(FILTROS_PROGRAMACAO_PADRAO)}
          >
            <X className="h-3 w-3" />
            Limpar filtros
          </Button>
        </div>
      )}
    </div>
  );
}
