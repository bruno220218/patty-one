import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { indiceColuna, lerXlsx, linhasDaPlanilha } from "./xlsx-lite";

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const SHARED = `<sst ${NS}><si><t>Código</t></si><si><t>Tipo</t></si><si><r><t>OUT</t></r><r><t>DOOR</t></r></si></sst>`;
const SHEET = `<worksheet ${NS}><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
<row r="2"><c r="A2" t="inlineStr"><is><t>1182</t></is></c><c r="B2"><v>27</v></c><c r="C2" t="s"><v>2</v></c></row>
</sheetData></worksheet>`;

/** A zip with the given files: deflated, or stored when `guardar`. */
function zip(arquivos: Record<string, string>, guardar = false): ArrayBuffer {
  const enc = new TextEncoder();
  const partes: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let pos = 0;
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    const n = enc.encode(nome);
    const cru = enc.encode(conteudo);
    const dados = guardar ? cru : new Uint8Array(deflateRawSync(cru));
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, guardar ? 0 : 8, true);
    local.setUint32(18, dados.length, true);
    local.setUint32(22, cru.length, true);
    local.setUint16(26, n.length, true);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(10, guardar ? 0 : 8, true);
    cd.setUint32(20, dados.length, true);
    cd.setUint32(24, cru.length, true);
    cd.setUint16(28, n.length, true);
    cd.setUint32(42, pos, true);
    partes.push(new Uint8Array(local.buffer), n, dados);
    central.push(new Uint8Array(cd.buffer), n);
    pos += 30 + n.length + dados.length;
  }
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, Object.keys(arquivos).length, true);
  fim.setUint16(10, Object.keys(arquivos).length, true);
  fim.setUint32(12, tamCentral, true);
  fim.setUint32(16, pos, true);
  const tudo = [...partes, ...central, new Uint8Array(fim.buffer)];
  const out = new Uint8Array(tudo.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of tudo) {
    out.set(p, o);
    o += p.length;
  }
  return out.buffer;
}

describe("xlsx-lite", () => {
  it("maps column letters", () => {
    expect(indiceColuna("A1")).toBe(0);
    expect(indiceColuna("C7")).toBe(2);
    expect(indiceColuna("AB12")).toBe(27);
  });

  it("reads shared, inline and plain values in their columns", () => {
    expect(linhasDaPlanilha(SHEET, SHARED)).toEqual([
      ["Código", "", "Tipo"],
      ["1182", "27", "OUTDOOR"],
    ]);
  });

  it("reads the first sheet of a deflated or stored .xlsx", async () => {
    const arquivos = { "xl/sharedStrings.xml": SHARED, "xl/worksheets/sheet1.xml": SHEET };
    const esperado = [
      ["Código", "", "Tipo"],
      ["1182", "27", "OUTDOOR"],
    ];
    expect(await lerXlsx(zip(arquivos))).toEqual(esperado);
    expect(await lerXlsx(zip(arquivos, true))).toEqual(esperado);
  });

  it("refuses a file that is not a zip", async () => {
    await expect(lerXlsx(new TextEncoder().encode("a;b\n1;2").buffer)).rejects.toThrow(
      /não é uma planilha/,
    );
  });
});
