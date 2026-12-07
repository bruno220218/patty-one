/**
 * Minimal .xlsx reader (first sheet → rows of text), with no dependency: an .xlsx is a zip, read
 * here from its central directory and inflated with the platform's DecompressionStream. Only
 * what the SIGE exports need — shared strings, inline strings and plain values; styles ignored.
 */

type Entrada = { nome: string; metodo: number; tamanho: number; inicio: number };

function entradasZip(buf: ArrayBuffer): Entrada[] {
  const v = new DataView(buf);
  // End of central directory: signature 0x06054b50, searched from the end (comment ≤ 64 KiB).
  let fim = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new Error("O arquivo não é uma planilha .xlsx válida.");
  const total = v.getUint16(fim + 10, true);
  let p = v.getUint32(fim + 16, true);
  const dec = new TextDecoder();
  const entradas: Entrada[] = [];
  for (let n = 0; n < total; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("Planilha .xlsx corrompida.");
    const metodo = v.getUint16(p + 10, true);
    const tamanho = v.getUint32(p + 20, true);
    const lenNome = v.getUint16(p + 28, true);
    const lenExtra = v.getUint16(p + 30, true);
    const lenComent = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const nome = dec.decode(new Uint8Array(buf, p + 46, lenNome));
    // The data starts after the local header, whose name/extra lengths may differ.
    const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    entradas.push({ nome, metodo, tamanho, inicio });
    p += 46 + lenNome + lenExtra + lenComent;
  }
  return entradas;
}

async function lerEntrada(buf: ArrayBuffer, e: Entrada): Promise<string> {
  const dados = new Uint8Array(buf, e.inicio, e.tamanho);
  if (e.metodo === 0) return new TextDecoder().decode(dados);
  if (e.metodo !== 8) throw new Error("Compressão da planilha não suportada.");
  const entrada = new ReadableStream<BufferSource>({
    start(c) {
      c.enqueue(dados);
      c.close();
    },
  });
  const leitor = entrada.pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const pedacos: Uint8Array[] = [];
  for (let r = await leitor.read(); !r.done; r = await leitor.read()) pedacos.push(r.value);
  const tudo = new Uint8Array(pedacos.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of pedacos) {
    tudo.set(p, o);
    o += p.length;
  }
  return new TextDecoder().decode(tudo);
}

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

/** "AB12" → 27 (0-based column). */
export function indiceColuna(ref: string): number {
  const letras = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  let n = 0;
  for (const c of letras) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

const textoDe = (el: Element) =>
  Array.from(el.getElementsByTagNameNS(NS, "t"))
    .map((t) => t.textContent ?? "")
    .join("");

/** Rows of the sheet XML as text (shared strings resolved). */
export function linhasDaPlanilha(sheetXml: string, sharedXml: string | null): string[][] {
  const parser = new DOMParser();
  const compartilhadas = sharedXml
    ? Array.from(
        parser.parseFromString(sharedXml, "application/xml").getElementsByTagNameNS(NS, "si"),
      ).map(textoDe)
    : [];
  const doc = parser.parseFromString(sheetXml, "application/xml");
  return Array.from(doc.getElementsByTagNameNS(NS, "row")).map((row) => {
    const linha: string[] = [];
    for (const c of Array.from(row.getElementsByTagNameNS(NS, "c"))) {
      const tipo = c.getAttribute("t");
      const v = c.getElementsByTagNameNS(NS, "v")[0]?.textContent ?? "";
      const valor =
        tipo === "s" ? (compartilhadas[Number(v)] ?? "") : tipo === "inlineStr" ? textoDe(c) : v;
      linha[indiceColuna(c.getAttribute("r") ?? "")] = valor;
    }
    return Array.from(linha, (x) => x ?? "");
  });
}

/** First sheet of an .xlsx file as rows of text. */
export async function lerXlsx(buf: ArrayBuffer): Promise<string[][]> {
  const entradas = entradasZip(buf);
  const achar = (nome: string) => entradas.find((e) => e.nome === nome);
  const planilha =
    achar("xl/worksheets/sheet1.xml") ??
    entradas
      .filter((e) => /^xl\/worksheets\/[^/]+\.xml$/.test(e.nome))
      .sort((a, b) => a.nome.localeCompare(b.nome))[0];
  if (!planilha) throw new Error("A planilha não tem nenhuma aba.");
  const compartilhadas = achar("xl/sharedStrings.xml");
  return linhasDaPlanilha(
    await lerEntrada(buf, planilha),
    compartilhadas ? await lerEntrada(buf, compartilhadas) : null,
  );
}
