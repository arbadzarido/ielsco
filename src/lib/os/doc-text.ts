// Plain-text extraction for document search. Reads a file's bytes and returns its words; never writes anything back.
//
//   DOCX / PPTX / XLSX  zip archives of XML: the text runs are read in order.
//   PDF                 text-drawing operators in each page's content stream, decoded through the font's ToUnicode
//                       map when there is one. Scanned PDFs (images only) have no text to read and say so.
//   Google Docs/Slides/Sheets are exported as text by the Drive API (see search-indexer.ts), not parsed here.

import { inflateSync, unzipSync, unzlibSync, strFromU8 } from "fflate";

export const MAX_TEXT = 200_000;
export type Extracted = { text: string; note?: string };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decodeXml = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? m);

export function tidy(s: string): string {
  return s.replace(/\r/g, "").replace(/[ \t\f\v ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_TEXT);
}

// ── Office Open XML ───────────────────────────────────────────────────────────────────────────────────────────────────
function unzip(bytes: Uint8Array, want: (name: string) => boolean): Record<string, string> {
  const files = unzipSync(bytes, { filter: (f) => want(f.name) });
  const out: Record<string, string> = {};
  for (const [name, data] of Object.entries(files)) out[name] = strFromU8(data);
  return out;
}
const runs = (xml: string, tag: string) => {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, "g");
  const out: string[] = []; let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(decodeXml(m[1]));
  return out;
};
const byNumber = (a: string, b: string) => Number(a.match(/(\d+)\.xml$/)?.[1] ?? 0) - Number(b.match(/(\d+)\.xml$/)?.[1] ?? 0);

export function docxText(bytes: Uint8Array): Extracted {
  const f = unzip(bytes, (n) => n === "word/document.xml" || /^word\/(header|footer|footnotes)\d*\.xml$/.test(n));
  const body = (f["word/document.xml"] ?? "").replace(/<\/w:p>/g, "\n").replace(/<w:tab\/>/g, " ").replace(/<w:br\/>/g, "\n");
  const parts = [body, ...Object.keys(f).filter((n) => n !== "word/document.xml").map((n) => f[n].replace(/<\/w:p>/g, "\n"))];
  return { text: tidy(parts.map((x) => runs(x.replace(/\n/g, "<w:t>\n</w:t>"), "w:t").join("")).join("\n")) };
}

export function pptxText(bytes: Uint8Array): Extracted {
  const f = unzip(bytes, (n) => /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(n));
  const slides = Object.keys(f).filter((n) => n.startsWith("ppt/slides/")).sort(byNumber);
  const notes = Object.keys(f).filter((n) => n.startsWith("ppt/notesSlides/")).sort(byNumber);
  const read = (n: string) => runs(f[n].replace(/<\/a:p>/g, "<a:t>\n</a:t>"), "a:t").join("");
  return { text: tidy([...slides.map((n, i) => `Slide ${i + 1}\n${read(n)}`), ...notes.map(read)].join("\n\n")) };
}

export function xlsxText(bytes: Uint8Array): Extracted {
  const f = unzip(bytes, (n) => n === "xl/sharedStrings.xml" || n === "xl/workbook.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const sheetNames = [...(f["xl/workbook.xml"] ?? "").matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => decodeXml(m[1]));
  const shared = (f["xl/sharedStrings.xml"] ?? "").split(/<\/si>/).map((si) => runs(si, "t").join(""));
  const inline = Object.keys(f).filter((n) => n.startsWith("xl/worksheets/")).sort(byNumber).map((n) => runs(f[n], "t").join(" "));
  return { text: tidy([sheetNames.join(" · "), shared.filter(Boolean).join("\n"), inline.join("\n")].join("\n")) };
}

// ── PDF ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
type PdfObj = { dict: string; stream?: Uint8Array };
const latin1 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return s; };

function inflate(data: Uint8Array): Uint8Array | null {
  try { return unzlibSync(data); } catch { /* not zlib-wrapped */ }
  try { return inflateSync(data); } catch { return null; }
}

function readObjects(raw: string, bytes: Uint8Array): Map<string, PdfObj> {
  const objs = new Map<string, PdfObj>();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length;
    const end = raw.indexOf("endobj", start);
    if (end < 0) break;
    const body = raw.slice(start, end);
    const si = body.search(/\bstream\r?\n/);
    if (si >= 0) {
      const dict = body.slice(0, si);
      const dataStart = start + si + body.slice(si).match(/^stream\r?\n/)![0].length;
      const lenM = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
      let dataEnd = lenM ? dataStart + Number(lenM[1]) : start + body.lastIndexOf("endstream");
      if (dataEnd > start + body.length || dataEnd < dataStart) dataEnd = start + body.lastIndexOf("endstream");
      let stream: Uint8Array | undefined = bytes.subarray(dataStart, dataEnd);
      if (/\/FlateDecode/.test(dict)) stream = inflate(stream) ?? undefined;
      else if (/\/Filter/.test(dict)) stream = undefined; // images and other encodings carry no text we can read
      objs.set(`${m[1]} ${m[2]}`, { dict, stream });
    } else objs.set(`${m[1]} ${m[2]}`, { dict: body });
    re.lastIndex = end;
  }
  // Objects packed inside object streams (PDF 1.5+).
  for (const o of [...objs.values()]) {
    if (!/\/Type\s*\/ObjStm/.test(o.dict) || !o.stream) continue;
    const n = Number(o.dict.match(/\/N\s+(\d+)/)?.[1] ?? 0), first = Number(o.dict.match(/\/First\s+(\d+)/)?.[1] ?? 0);
    const s = latin1(o.stream);
    const head = s.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < n; i++) {
      const num = head[i * 2], off = head[i * 2 + 1], next = i + 1 < n ? head[i * 2 + 3] : s.length - first;
      if (!objs.has(`${num} 0`)) objs.set(`${num} 0`, { dict: s.slice(first + off, first + next) });
    }
  }
  return objs;
}

type CMap = { bytes: number; map: Map<number, string> };
function parseCMap(src: string): CMap {
  const map = new Map<number, string>();
  const hexStr = (h: string) => { let out = ""; for (let i = 0; i + 4 <= h.length; i += 4) out += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return out || String.fromCharCode(parseInt(h, 16)); };
  let bytes = 1;
  const cs = src.match(/begincodespacerange\s*<([0-9a-fA-F]+)>/);
  if (cs) bytes = Math.max(1, cs[1].length / 2);
  for (const block of src.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const p of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(parseInt(p[1], 16), hexStr(p[2]));
  for (const block of src.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const p of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
      const lo = parseInt(p[1], 16), hi = parseInt(p[2], 16);
      if (hi - lo > 5000) continue;
      if (p[3].startsWith("[")) {
        const list = [...p[3].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => hexStr(x[1]));
        for (let c = lo; c <= hi; c++) map.set(c, list[c - lo] ?? "");
      } else {
        const base = p[3].slice(1, -1);
        const start = parseInt(base.slice(-4) || "0", 16), prefix = base.length > 4 ? hexStr(base.slice(0, -4)) : "";
        for (let c = lo; c <= hi; c++) map.set(c, prefix + String.fromCharCode(start + (c - lo)));
      }
    }
  }
  return { bytes, map };
}

const ref = (s: string | undefined) => s?.match(/(\d+)\s+(\d+)\s+R/)?.slice(1, 3).join(" ");

function pageFonts(page: PdfObj, objs: Map<string, PdfObj>, cache: Map<string, CMap | null>): Map<string, CMap | null> {
  const fonts = new Map<string, CMap | null>();
  let node: PdfObj | undefined = page, hops = 0;
  let res: string | undefined;
  while (node && hops++ < 20 && !res) {
    const r = node.dict.match(/\/Resources\s*(\d+\s+\d+\s+R|<<)/);
    if (r) {
      if (r[1] === "<<") { const i = node.dict.indexOf("/Resources"); res = balanced(node.dict, node.dict.indexOf("<<", i)); }
      else res = objs.get(ref(r[1])!)?.dict;
    }
    node = objs.get(ref(node.dict.match(/\/Parent\s+(\d+\s+\d+\s+R)/)?.[1]) ?? "");
  }
  if (!res) return fonts;
  const fm = res.match(/\/Font\s*(\d+\s+\d+\s+R|<<)/);
  if (!fm) return fonts;
  const fontDict = fm[1] === "<<" ? balanced(res, res.indexOf("<<", res.indexOf("/Font"))) : objs.get(ref(fm[1])!)?.dict ?? "";
  for (const f of fontDict.matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+\s+\d+)\s+R/g)) {
    const id = f[2];
    if (!cache.has(id)) {
      const tu = ref(objs.get(id)?.dict.match(/\/ToUnicode\s+(\d+\s+\d+\s+R)/)?.[1]);
      const s = tu ? objs.get(tu)?.stream : undefined;
      cache.set(id, s ? parseCMap(latin1(s)) : null);
    }
    fonts.set(f[1], cache.get(id) ?? null);
  }
  return fonts;
}

function balanced(s: string, at: number): string {
  let depth = 0;
  for (let i = at; i < s.length - 1; i++) {
    if (s[i] === "<" && s[i + 1] === "<") { depth++; i++; } else if (s[i] === ">" && s[i + 1] === ">") { depth--; i++; if (depth === 0) return s.slice(at, i + 1); }
  }
  return s.slice(at);
}

function literalBytes(s: string, i: number): [number[], number] {
  const out: number[] = []; let depth = 1; i++;
  while (i < s.length && depth > 0) {
    const c = s[i];
    if (c === "\\") {
      const n = s[i + 1];
      const esc: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
      if (n in esc) { out.push(esc[n]); i += 2; continue; }
      if (/[0-7]/.test(n)) { const o = s.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)![0]; out.push(parseInt(o, 8) & 255); i += 1 + o.length; continue; }
      i += 2; continue; // line continuation or unknown escape
    }
    if (c === "(") depth++;
    if (c === ")") { depth--; if (depth === 0) { i++; break; } }
    out.push(c.charCodeAt(0) & 255); i++;
  }
  return [out, i];
}

function decodeBytes(b: number[], font: CMap | null): string {
  if (!font) return String.fromCharCode(...b);
  let out = "";
  for (let i = 0; i + font.bytes <= b.length; i += font.bytes) {
    let code = 0; for (let k = 0; k < font.bytes; k++) code = (code << 8) | b[i + k];
    out += font.map.get(code) ?? (font.bytes === 1 ? String.fromCharCode(code) : "");
  }
  return out;
}

function contentText(src: string, fonts: Map<string, CMap | null>): string {
  let out = "", font: CMap | null = null, i = 0;
  const ARR = Symbol("[");
  const stack: unknown[] = [];
  const emit = (b: number[]) => { out += decodeBytes(b, font); };
  while (i < src.length) {
    const c = src[i];
    if (c === "(") { const [b, j] = literalBytes(src, i); stack.push(b); i = j; continue; }
    if (c === "<" && src[i + 1] !== "<") {
      const j = src.indexOf(">", i); const h = src.slice(i + 1, j < 0 ? src.length : j).replace(/\s+/g, "");
      const b: number[] = []; for (let k = 0; k < h.length; k += 2) b.push(parseInt(h.slice(k, k + 2).padEnd(2, "0"), 16));
      stack.push(b); i = j < 0 ? src.length : j + 1; continue;
    }
    if (c === "[") { stack.push(ARR); i++; continue; }
    if (c === "]") {
      const items: unknown[] = [];
      while (stack.length && stack[stack.length - 1] !== ARR) items.unshift(stack.pop());
      stack.pop(); stack.push({ arr: items }); i++; continue;
    }
    if (c === "%") { const j = src.indexOf("\n", i); i = j < 0 ? src.length : j; continue; }
    if (/\s/.test(c)) { i++; continue; }
    const m = src.slice(i, i + 64).match(/^(\/[^\s/<>\[\]()%]+|-?\d*\.?\d+|[A-Za-z'"*]+[0-9]?)/);
    if (!m) { i++; continue; }
    const tok = m[1]; i += tok.length;
    if (tok.startsWith("/")) { stack.push(tok); continue; }
    if (/^-?\d*\.?\d+$/.test(tok)) { stack.push(Number(tok)); continue; }
    const top = stack[stack.length - 1];
    switch (tok) {
      case "Tf": { const name = String(stack[stack.length - 2] ?? "").slice(1); font = fonts.get(name) ?? null; break; }
      case "Tj": case "'": case "\"": if (Array.isArray(top)) { if (tok !== "Tj") out += "\n"; emit(top as number[]); } break;
      case "TJ": {
        const arr = (top as { arr?: unknown[] } | undefined)?.arr ?? [];
        for (const x of arr) { if (Array.isArray(x)) emit(x as number[]); else if (typeof x === "number" && x < -180) out += " "; }
        break;
      }
      case "Td": case "TD": out += Math.abs(Number(top)) > 0.5 ? "\n" : " "; break;
      case "T*": case "ET": case "Tm": out += "\n"; break;
    }
    stack.length = 0;
  }
  return out;
}

export function pdfText(bytes: Uint8Array): Extracted {
  const raw = latin1(bytes);
  if (!raw.startsWith("%PDF")) return { text: "", note: "Not a PDF file" };
  if (/\/Encrypt\s/.test(raw)) return { text: "", note: "The PDF is encrypted" };
  const objs = readObjects(raw, bytes);
  const pages = [...objs.values()].filter((o) => /\/Type\s*\/Page(?!s)\b/.test(o.dict));
  const cache = new Map<string, CMap | null>();
  const parts: string[] = [];
  for (const p of pages) {
    const fonts = pageFonts(p, objs, cache);
    const cm = p.dict.match(/\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/);
    if (!cm) continue;
    const ids = [...cm[1].matchAll(/(\d+)\s+(\d+)\s+R/g)].map((x) => `${x[1]} ${x[2]}`);
    const src = ids.map((id) => objs.get(id)?.stream).filter(Boolean).map((s) => latin1(s!)).join("\n");
    parts.push(contentText(src, fonts));
    if (parts.join("").length > MAX_TEXT) break;
  }
  const text = tidy(parts.join("\n\n"));
  // Garbage check: text from fonts without a usable map is mostly symbols.
  const letters = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
  if (text.length < 20 || letters / Math.max(1, text.replace(/\s/g, "").length) < 0.6)
    return { text: "", note: pages.length ? "No readable text (scanned pages or fonts without a text map)" : "No pages found" };
  return { text };
}

export const OFFICE = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
} as const;
export const GOOGLE_EXPORT: Record<string, string> = {
  "application/vnd.google-apps.document": "text/plain",
  "application/vnd.google-apps.presentation": "text/plain",
  "application/vnd.google-apps.spreadsheet": "text/csv",
};

export function extractFromBytes(mime: string, bytes: Uint8Array): Extracted {
  if (mime === "application/pdf") return pdfText(bytes);
  if (mime === OFFICE.docx) return docxText(bytes);
  if (mime === OFFICE.xlsx) return xlsxText(bytes);
  if (mime === OFFICE.pptx) return pptxText(bytes);
  if (mime.startsWith("text/")) return { text: tidy(new TextDecoder().decode(bytes)) };
  return { text: "", note: "This file type is not read; its name and details are searchable" };
}
export const readable = (mime: string) => mime in GOOGLE_EXPORT || mime === "application/pdf" || Object.values(OFFICE).includes(mime as never) || mime.startsWith("text/");
