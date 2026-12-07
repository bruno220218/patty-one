import { useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { PageHeader } from "@/components/app/page-header";
import {
  midiaRepository,
  prepararPontosSige,
  type PontoSige,
  type ResultadoImportacaoPontos,
} from "@/lib/data";
import { lerXlsx } from "@/lib/xlsx-lite";

export const Route = createFileRoute("/_authenticated/_gestor/importar-pontos")({
  head: () => ({
    meta: [
      { title: "Importar pontos do SIGE — Patty One" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ImportarPontosPage,
});

const LOTE = 100;

const medidas = (p: PontoSige) =>
  p.largura && p.altura
    ? `${p.largura.toLocaleString("pt-BR")} × ${p.altura.toLocaleString("pt-BR")} m`
    : "";

/** Gestão: the SIGE "produtos" spreadsheet (.xlsx) becomes the Mídia OOH points. */
function ImportarPontosPage() {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState("");
  const [pontos, setPontos] = useState<PontoSige[]>([]);
  const [erro, setErro] = useState("");
  const [importando, setImportando] = useState(false);
  const [progresso, setProgresso] = useState(0);
  const [resultado, setResultado] = useState<ResultadoImportacaoPontos | null>(null);

  async function lerArquivo(file: File) {
    setErro("");
    setPontos([]);
    setResultado(null);
    setProgresso(0);
    setArquivo(file.name);
    try {
      const lidos = prepararPontosSige(await lerXlsx(await file.arrayBuffer()));
      if (!lidos.length) throw new Error("A planilha não tem nenhum ponto.");
      setPontos(lidos);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ler a planilha.");
    }
  }

  async function importar() {
    setImportando(true);
    setErro("");
    const total: ResultadoImportacaoPontos = { inseridos: 0, atualizados: 0, tiposCriados: 0 };
    try {
      for (let inicio = 0; inicio < pontos.length; inicio += LOTE) {
        const r = await midiaRepository.importarPontosSige(pontos.slice(inicio, inicio + LOTE));
        total.inseridos += r.inseridos;
        total.atualizados += r.atualizados;
        total.tiposCriados += r.tiposCriados;
        setProgresso(Math.round((Math.min(inicio + LOTE, pontos.length) / pontos.length) * 100));
      }
      setResultado(total);
    } catch (e) {
      setErro(
        `Importação interrompida: ${e instanceof Error ? e.message : "falha de conexão"}. ${total.inseridos + total.atualizados} pontos já foram gravados; importar de novo não duplica.`,
      );
    } finally {
      setImportando(false);
      void queryClient.invalidateQueries({ queryKey: ["midia"] });
    }
  }

  const porTipo = Object.entries(
    pontos.reduce<Record<string, number>>((acc, p) => {
      acc[p.tipo] = (acc[p.tipo] ?? 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader
        title="Importar pontos do SIGE"
        description="Planilha de produtos exportada do SIGE (.xlsx). Cada ponto é gravado pelo código: os novos entram e os que já existem são atualizados, sem duplicar. Situação, fotos, coordenadas e ocupação não são alterados."
        action={
          <Button asChild variant="outline">
            <Link to="/midia-ooh" search={{ busca: "", tipo: "", status: "" }}>
              <ArrowLeft />
              Ver pontos
            </Link>
          </Button>
        }
      />
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-5">
          <FileSpreadsheet className="h-8 w-8 text-primary" />
          <input
            ref={input}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            disabled={importando}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void lerArquivo(file);
              e.target.value = "";
            }}
          />
          <Button variant="outline" disabled={importando} onClick={() => input.current?.click()}>
            <Upload />
            Selecionar planilha
          </Button>
          <span className="min-w-0 text-sm break-all text-muted-foreground">{arquivo}</span>
        </div>

        {erro && (
          <p role="alert" className="text-sm text-destructive">
            {erro}
          </p>
        )}

        {pontos.length > 0 && (
          <>
            <p className="text-sm">
              <strong>{pontos.length.toLocaleString("pt-BR")}</strong> pontos:{" "}
              {porTipo.map(([t, n]) => `${t} ${n}`).join(" · ")}
            </p>
            <div className="max-h-96 overflow-auto rounded-xl border bg-card">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
                  <tr>
                    {["Código", "Tipo", "Local", "Medidas", "Proprietário", "Estrutura"].map(
                      (h) => (
                        <th key={h} className="p-3 whitespace-nowrap">
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {pontos.slice(0, 30).map((p) => (
                    <tr key={p.codigo} className="border-t">
                      <td className="p-3 whitespace-nowrap">{p.codigo}</td>
                      <td className="p-3">{p.tipo}</td>
                      <td className="p-3">
                        {p.nome}
                        {p.cidade && (
                          <span className="block text-xs text-muted-foreground">
                            {[p.bairro, p.cidade].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </td>
                      <td className="p-3 whitespace-nowrap">{medidas(p)}</td>
                      <td className="p-3">{p.proprietario}</td>
                      <td className="p-3">{p.estrutura}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center gap-4">
              <Button onClick={() => void importar()} disabled={importando}>
                {importando ? <Loader2 className="animate-spin" /> : <Upload />}
                {importando ? "Importando…" : "Importar pontos"}
              </Button>
              <span className="text-sm">{progresso}%</span>
            </div>
            <Progress value={progresso} aria-label="Progresso da importação" />
          </>
        )}

        {resultado && (
          <p className="text-sm" aria-live="polite">
            Importação concluída: <strong>{resultado.inseridos}</strong> pontos novos e{" "}
            <strong>{resultado.atualizados}</strong> atualizados
            {resultado.tiposCriados > 0 && (
              <>
                {" "}
                (<strong>{resultado.tiposCriados}</strong> tipos de mídia criados)
              </>
            )}
            .
          </p>
        )}
      </div>
    </>
  );
}
