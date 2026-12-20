// Tracker table export and copy helpers (src/lib/os/table-export.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cellText, collectEmails, csvCell, exportFileName, toCsv, toTsv } from "../src/lib/os/table-export.ts";

const rows = [
  { name: "Ana, PhD", email: "Ana@Example.org", note: 'said "yes"\nthen left', tags: ["a", "b"] },
  { name: "=HYPERLINK(\"x\")", email: "ana@example.org; bo@uni.ac.id", note: null, tags: [] },
  { name: "Cy", email: "not an email", note: "-5", tags: [] },
];
const cols = [
  { label: "Name", value: (r) => r.name },
  { label: "Email", value: (r) => r.email, email: true },
  { label: "Note", value: (r) => r.note },
  { label: "Tags", value: (r) => r.tags },
];

test("cellText neutralises formulas but keeps negative numbers", () => {
  assert.equal(cellText("=1+1"), "'=1+1");
  assert.equal(cellText("@cmd"), "'@cmd");
  assert.equal(cellText("-5"), "-5");
  assert.equal(cellText(null), "");
  assert.equal(cellText(true), "Yes");
  assert.equal(cellText(["x", "", "y"]), "x; y");
});

test("csvCell quotes commas, quotes and line breaks", () => {
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("plain"), "plain");
});

test("toCsv has a BOM, a header and CRLF rows", () => {
  const csv = toCsv(rows, cols);
  assert.ok(csv.startsWith("\uFEFFName,Email,Note,Tags\r\n"));
  assert.ok(csv.includes('"Ana, PhD",Ana@Example.org,"said ""yes""\nthen left",a; b\r\n'));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.equal(csv.trimEnd().split("\r\n").length, 4);
});

test("toTsv keeps one row per line and one value per cell", () => {
  const tsv = toTsv(rows, cols).split("\n");
  assert.equal(tsv.length, 4);
  assert.deepEqual(tsv[0].split("\t"), ["Name", "Email", "Note", "Tags"]);
  assert.deepEqual(tsv[1].split("\t"), ["Ana, PhD", "Ana@Example.org", 'said "yes" then left', "a; b"]);
});

test("collectEmails dedupes, lower-cases and skips non-addresses", () => {
  assert.deepEqual(collectEmails(rows, cols), ["ana@example.org", "bo@uni.ac.id"]);
  assert.deepEqual(collectEmails(rows, cols.filter((c) => !c.email)), []);
});

test("exportFileName is dated in Jakarta time", () => {
  assert.equal(exportFileName("Speakers", new Date("2026-12-19T18:00:00Z")), "speakers-2026-12-20.csv");
  assert.equal(exportFileName("company-os-accounts-current", new Date("2026-12-19T10:00:00Z")), "company-os-accounts-current-2026-12-19.csv");
});
