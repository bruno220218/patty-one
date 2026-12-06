import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/app/operacao-ui";
import { useCalendarioBissemanas, usePontosMidia, useTiposMidia } from "@/hooks/use-data";
import {
  bissemanaDoPeriodo,
  bissemanasParaVenda,
  descricaoComProduto,
  hojeISO,
  pontosParaVenda,
  produtoDoItem,
  produtoPorBissemana,
  rotuloBissemanaVenda,
} from "@/lib/data";

type CamposMidia = {
  descricao: string;
  ponto: string;
  periodoInicio: string;
  periodoFim: string;
};

/**
 * Fields of a Mídia OOH item on a proposta/pedido: the product (tipos de mídia, kept at the start
 * of the description), the point, and the period — for Outdoor, picked by bi-semana.
 */
export function ItemMidiaCampos({
  item,
  indice,
  disabled,
  onChange,
}: {
  item: CamposMidia;
  indice: number;
  disabled: boolean;
  onChange: (patch: Partial<CamposMidia>) => void;
}) {
  const tipos = useTiposMidia();
  const calendario = useCalendarioBissemanas();
  const pontos = usePontosMidia();
  const produtos = (tipos.data ?? []).filter((t) => t.ativo).map((t) => t.nome);
  const produto = produtoDoItem(item.descricao, produtos);
  const porBissemana = produtoPorBissemana(produto);
  const opcoesPonto = pontosParaVenda(pontos.data ?? [], produto, item.ponto);
  const largura = porBissemana ? "md:col-span-3" : "md:col-span-9";
  const doItem = bissemanaDoPeriodo(calendario.data ?? [], item.periodoInicio, item.periodoFim);
  const opcoes = bissemanasParaVenda(calendario.data ?? [], hojeISO(), doItem);
  const chave = (b: { ano: number; numero: number }) => `${b.ano}-${b.numero}`;
  const n = indice + 1;

  return (
    <>
      <select
        aria-label={`Produto do item ${n}`}
        className={`${selectClass} md:col-span-3`}
        value={produto}
        disabled={disabled}
        onChange={(e) =>
          onChange({ descricao: descricaoComProduto(item.descricao, e.target.value, produtos) })
        }
      >
        <option value="">Produto…</option>
        {produtos.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>
      {/* Points of the chosen product, by code (the colagem order finds the point by it); free
          text while no product is chosen or the product has no registered points. */}
      {opcoesPonto.length ? (
        <select
          aria-label={`Ponto do item ${n}`}
          className={`${selectClass} ${largura}`}
          value={item.ponto}
          disabled={disabled}
          onChange={(e) => onChange({ ponto: e.target.value })}
        >
          <option value="">Ponto…</option>
          {opcoesPonto.map((p) => (
            <option key={p.codigo} value={p.codigo}>
              {p.rotulo}
            </option>
          ))}
        </select>
      ) : (
        <Input
          aria-label={`Ponto do item ${n}`}
          placeholder="Ponto (ex.: Outdoor 9x3 — Av. Brasil, 1200)"
          className={largura}
          value={item.ponto}
          disabled={disabled}
          onChange={(e) => onChange({ ponto: e.target.value })}
        />
      )}
      {porBissemana && (
        <select
          aria-label={`Bi-semana do item ${n}`}
          className={`${selectClass} md:col-span-6`}
          value={doItem ? chave(doItem) : ""}
          disabled={disabled}
          onChange={(e) => {
            const b = opcoes.find((o) => chave(o) === e.target.value);
            onChange(
              b
                ? { periodoInicio: b.inicio, periodoFim: b.fim }
                : { periodoInicio: "", periodoFim: "" },
            );
          }}
        >
          <option value="">Bi-semana…</option>
          {opcoes.map((b) => (
            <option key={chave(b)} value={chave(b)}>
              {rotuloBissemanaVenda(b)}
            </option>
          ))}
        </select>
      )}
      <label className="flex items-center gap-2 text-sm md:col-span-3">
        De
        <Input
          type="date"
          aria-label={`Início do período do item ${n}`}
          value={item.periodoInicio}
          disabled={disabled}
          onChange={(e) => onChange({ periodoInicio: e.target.value })}
        />
      </label>
      <label className="flex items-center gap-2 text-sm md:col-span-3">
        até
        <Input
          type="date"
          aria-label={`Fim do período do item ${n}`}
          value={item.periodoFim}
          disabled={disabled}
          onChange={(e) => onChange({ periodoFim: e.target.value })}
        />
      </label>
    </>
  );
}
