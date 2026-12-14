// Company OS search: the query parser (src/lib/os/search.ts) and the document text reader (src/lib/os/doc-text.ts).
// The parser is deterministic: no model call. Permission checks live in the database (tests/db/company-os-search.pg.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8, zlibSync } from "fflate";
import * as S from "../src/lib/os/search.ts";
import * as D from "../src/lib/os/doc-text.ts";
import { pickQueue } from "../src/lib/os/search-indexer.ts";

const ctx = {
  today: "2026-12-15",
  people: [
    { id: "PPL-0007", full_name: "Ren Hartono", short_name: "Ren" },
    { id: "PPL-0009", full_name: "Andi Akbar", short_name: "Andi" },
    { id: "PPL-0010", full_name: "Andi Budiman", short_name: "Andi" },
  ],
  divisions: [{ id: "growth", code: "GRW", name: "Growth" }, { id: "bd", code: "BD", name: "Business Development" }],
  aliases: [{ term: "gif", expands_to: ["global impact fellowship"] }],
};
const chip = (p, kind) => p.chips.find((c) => c.kind === kind);

test("intent: 'overdue tasks Ren' becomes Tasks · Overdue · Owner Ren", () => {
  const p = S.parseQuery("overdue tasks Ren", ctx);
  assert.equal(chip(p, "group").value, "tasks");
  assert.ok(chip(p, "overdue"));
  assert.equal(chip(p, "owner").value, "PPL-0007");
  assert.equal(p.text, "");
});

test("intent: aliases widen matching (GIF → Global Impact Fellowship) and plurals match", () => {
  const p = S.parseQuery("GIF Bangladesh delegates", ctx);
  assert.equal(p.chips.length, 0);
  assert.match(p.tsq, /gif:\* \| \(global:\* & impact:\* & fellowship:\*\)/);
  assert.match(p.tsq, /bangladesh:\*/);
  assert.match(p.tsq, /participant:\*/);
});

test("intent: help questions search Help first; category words become suggestions, not filters", () => {
  const p = S.parseQuery("how to submit a report", ctx);
  assert.equal(p.help, true);
  assert.equal(chip(p, "group"), undefined);
  assert.deepEqual(p.alternatives, ["reports"]);
  assert.equal(p.text, "submit report");
  assert.equal(S.parseQuery("cara isi laporan", ctx).help, true);
  assert.equal(S.parseQuery("where is the brand kit?", ctx).help, true);
});

test("intent: workspace + document words ('Elco investor proposal')", () => {
  const p = S.parseQuery("Elco investor proposal", ctx);
  assert.equal(chip(p, "company").value, "ELC");
  assert.equal(chip(p, "group").value, "documents");
  assert.equal(p.text, "investor");
});

test("intent: states, divisions, dates and file types", () => {
  const a = S.parseQuery("blocked growth projects", ctx);
  assert.equal(chip(a, "state").value, "blocked");
  assert.equal(chip(a, "division").value, "growth");
  assert.equal(chip(a, "group").value, "projects");
  const b = S.parseQuery("pdf contracts this week", ctx);
  assert.deepEqual(chip(b, "file").value, ["pdf"]);
  assert.deepEqual([chip(b, "time").from, chip(b, "time").to], ["2026-12-14", "2026-12-21"]);
  const c = S.parseQuery("meetings tomorrow", ctx);
  assert.equal(chip(c, "group").value, "calendar");
  assert.equal(chip(c, "time").from, "2026-12-16");
  assert.equal(chip(S.parseQuery("tugas terlambat", ctx), "overdue").word, "terlambat");
});

test("a lone category word or ambiguous name stays a text search with a suggestion", () => {
  const t = S.parseQuery("tasks", ctx);
  assert.equal(t.chips.length, 0);
  assert.deepEqual(t.alternatives, ["tasks"]);
  const a = S.parseQuery("Andi tasks", ctx);
  assert.equal(chip(a, "owner"), undefined, "two people are called Andi, so no owner filter");
  assert.equal(a.text, "andi");
  assert.ok(a.alternatives.includes("people"));
  const g = S.parseQuery("growth", ctx);
  assert.equal(chip(g, "division"), undefined, "a division name alone is searched, not filtered");
});

test("IDs are recognised and searched exactly", () => {
  for (const id of ["TSK-0342", "doc-0140", "PPL-0001"]) {
    const p = S.parseQuery(id, ctx);
    assert.equal(p.looksLikeId, true);
    assert.equal(p.chips.length, 0);
  }
  assert.equal(S.parseQuery("TSK 0342", ctx).looksLikeId, false);
});

test("tsquery is sanitised: operators and punctuation never reach Postgres", () => {
  const q = S.buildTsQuery(["a&b", "c|d", "!x", "(y)", "z:*", "'", "<->"], { aliases: [] });
  assert.doesNotMatch(q.replace(/:\*/g, "").replace(/[ &|()]/g, ""), /[!:'<>-]/);
  assert.equal(S.buildTsQuery([], { aliases: [] }), "");
  assert.equal(S.buildTsQuery(["---"], { aliases: [] }), "");
  assert.equal(S.buildTsQuery(["café"], { aliases: [] }), "cafe:*", "accents are folded, as in the index");
});

test("snippets: only «marked» text is highlighted, and nothing else is invented", () => {
  assert.deepEqual(S.snippetParts("Waiting for the «school» list"), [
    { text: "Waiting for the ", hit: false }, { text: "school", hit: true }, { text: " list", hit: false },
  ]);
  assert.deepEqual(S.snippetParts(null), []);
  const h = S.highlight("School list for GIF", "school gif");
  assert.deepEqual(h.filter((x) => x.hit).map((x) => x.text), ["School", "GIF"]);
  assert.deepEqual(S.highlight("abc", "(["), [{ text: "abc", hit: false }]);
});

test("time ranges are calendar-correct", () => {
  assert.deepEqual(S.timeRange("this month", "2026-12-15"), { from: "2026-12-01", to: "2027-01-01", label: "This month" });
  assert.equal(S.timeRange("last month", "2027-01-10").from, "2026-12-01");
  assert.equal(S.timeRange("next week", "2026-12-15").from, "2026-12-21");
  assert.equal(S.timeRange("someday", "2026-12-15"), null);
});

test("groups map entity types without overlap", () => {
  const seen = new Set();
  for (const g of S.GROUPS) for (const t of g.types) { assert.ok(!seen.has(t), `${t} is in two groups`); seen.add(t); }
  assert.equal(S.groupOf("candidate"), "recruitment");
  assert.equal(S.typesOf("all"), null);
  assert.deepEqual(S.typesOf("calendar"), ["event", "meeting"]);
});

// ── Document text ─────────────────────────────────────────────────────────────────────────────────────────────────────
test("DOCX, PPTX and XLSX text is read in order, entities decoded", () => {
  const docx = zipSync({ "word/document.xml": strToU8('<w:document><w:body><w:p><w:r><w:t>Partnership &amp; MoU</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">with Universitas </w:t></w:r><w:r><w:t>Brawijaya</w:t></w:r></w:p></w:body></w:document>') });
  assert.equal(D.docxText(docx).text, "Partnership & MoU\nwith Universitas Brawijaya");
  const pptx = zipSync({
    "ppt/slides/slide2.xml": strToU8("<p:sld><a:p><a:r><a:t>Second</a:t></a:r></a:p></p:sld>"),
    "ppt/slides/slide10.xml": strToU8("<p:sld><a:p><a:r><a:t>Tenth</a:t></a:r></a:p></p:sld>"),
    "ppt/slides/slide1.xml": strToU8("<p:sld><a:p><a:r><a:t>First</a:t></a:r></a:p></p:sld>"),
  });
  assert.deepEqual(D.pptxText(pptx).text.split("\n").filter((l) => !l.startsWith("Slide") && l), ["First", "Second", "Tenth"]);
  const xlsx = zipSync({
    "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="Budget" sheetId="1"/></sheets></workbook>'),
    "xl/sharedStrings.xml": strToU8("<sst><si><t>Venue</t></si><si><r><t>Cater</t></r><r><t>ing</t></r></si></sst>"),
    "xl/worksheets/sheet1.xml": strToU8('<worksheet><c t="inlineStr"><is><t>Inline note</t></is></c></worksheet>'),
  });
  const x = D.xlsxText(xlsx).text;
  for (const w of ["Budget", "Venue", "Catering", "Inline note"]) assert.ok(x.includes(w), w);
});

function makePdf(content, { compress = true, toUnicode = null } = {}) {
  const enc = new TextEncoder();
  const data = compress ? zlibSync(enc.encode(content)) : enc.encode(content);
  const parts = []; const push = (s) => parts.push(typeof s === "string" ? enc.encode(s) : s);
  push("%PDF-1.4\n");
  push("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n");
  push("2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /Font << /F1 5 0 R >> >> >> endobj\n");
  push("3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n");
  push(`4 0 obj << /Length ${data.length}${compress ? " /Filter /FlateDecode" : ""} >>\nstream\n`); push(data); push("\nendstream endobj\n");
  if (toUnicode) {
    push(`5 0 obj << /Type /Font /Subtype /Type0 /ToUnicode 6 0 R >> endobj\n`);
    push(`6 0 obj << /Length ${toUnicode.length} >>\nstream\n${toUnicode}\nendstream endobj\n`);
  } else push("5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n");
  push("trailer << /Root 1 0 R >>\n%%EOF");
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

test("PDF: compressed text, kerned TJ arrays, escapes and line moves", () => {
  const pdf = makePdf("BT /F1 12 Tf 72 700 Td (Global Impact Fellowship) Tj 0 -14 Td [(Dele) -20 (gates) -400 (\\(Bangladesh\\))] TJ ET");
  assert.equal(D.pdfText(pdf).text, "Global Impact Fellowship\nDelegates (Bangladesh)");
  assert.equal(D.pdfText(makePdf("BT /F1 12 Tf (Uncompressed text works too) Tj ET", { compress: false })).text, "Uncompressed text works too");
});

test("PDF: two-byte fonts are decoded through ToUnicode", () => {
  const cmap = "begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0001> <0045> <0002> <006C> endbfchar 1 beginbfrange <0003> <0004> <0063> endbfrange endcmap";
  // 0001=E 0002=l 0003=c (range) 0004=d (range)
  const r = D.pdfText(makePdf(`BT /F1 12 Tf <${"000100020003".repeat(7)}0004> Tj ET`, { toUnicode: cmap }));
  assert.equal(r.text, `${"Elc".repeat(7)}d`);
});

test("PDF: scanned, encrypted and non-PDF files are reported, never guessed", () => {
  assert.equal(D.pdfText(makePdf("q 600 0 0 800 0 0 cm /Im1 Do Q")).text, "");
  assert.match(D.pdfText(makePdf("q /Im1 Do Q")).note, /No readable text/);
  assert.match(D.pdfText(new TextEncoder().encode("hello")).note, /Not a PDF/);
  assert.match(D.pdfText(new TextEncoder().encode("%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj")).note, /encrypted/);
  assert.equal(D.extractFromBytes("image/png", new Uint8Array([1, 2])).text, "");
  assert.equal(D.readable("application/vnd.google-apps.document"), true);
  assert.equal(D.readable("image/png"), false);
});

test("text is capped and whitespace is tidied", () => {
  assert.equal(D.tidy("a \t b\n\n\n\nc  "), "a b\n\nc");
  assert.equal(D.tidy("x".repeat(D.MAX_TEXT + 50)).length, D.MAX_TEXT);
});

test("index queue: new first, then changed in Drive, failures retried at most 3 times", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  const doc = (id, mod) => ({ id, drive_file_id: `f-${id}`, drive_mime_type: "application/pdf", drive_modified_at: mod, updated_at: mod });
  const docs = [doc("A", "2026-12-01T00:00:00Z"), doc("B", "2026-12-10T00:00:00Z"), doc("C", "2026-12-01T00:00:00Z"), doc("D", "2026-12-01T00:00:00Z"), doc("E", "2026-12-01T00:00:00Z")];
  const texts = [
    { document_id: "B", status: "indexed", drive_modified_at: "2026-12-01T00:00:00Z", attempts: 0, updated_at: "2026-12-02T00:00:00Z" }, // changed since
    { document_id: "C", status: "indexed", drive_modified_at: "2026-12-01T00:00:00Z", attempts: 0, updated_at: "2026-12-02T00:00:00Z" }, // unchanged
    { document_id: "D", status: "failed", drive_modified_at: null, attempts: 1, updated_at: "2026-12-14T00:00:00Z" },                   // retry
    { document_id: "E", status: "failed", drive_modified_at: null, attempts: 3, updated_at: "2026-12-14T00:00:00Z" },                   // gave up
  ];
  assert.deepEqual(pickQueue(docs, texts, now).map((d) => d.id), ["A", "B", "D"]);
});
