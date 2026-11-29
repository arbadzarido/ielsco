// Submission rules on the client side (src/lib/os/submissions.ts) mirror os_task_submit; the report template renders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedUpload, checkSubmission, fileKind, lifecycle, linkKind } from "../src/lib/os/submissions.ts";
import { renderReportHtml } from "../src/lib/os/report-template.ts";

test("links are recognised from their address", () => {
  assert.equal(linkKind("https://docs.google.com/document/d/abc/edit"), "gdoc");
  assert.equal(linkKind("https://docs.google.com/spreadsheets/d/abc"), "gsheet");
  assert.equal(linkKind("https://drive.google.com/drive/folders/abc"), "gdrive");
  assert.equal(linkKind("https://drive.google.com/drive/u/0/folders/abc"), "gdrive");
  assert.equal(linkKind("https://drive.google.com/file/d/abc/view"), "file");
  assert.equal(linkKind("https://figma.com/file/x"), "link");
});

test("file kinds and the upload allow-list", () => {
  assert.equal(fileKind("slide-01.png", "image/png"), "image");
  assert.equal(fileKind("preview.pdf", "application/pdf"), "pdf");
  assert.equal(fileKind("brief.docx", ""), "word");
  assert.equal(fileKind("source.fig", ""), "file");
  assert.ok(allowedUpload("deck.pptx", "")); assert.ok(allowedUpload("photo.heic", "")); assert.ok(!allowedUpload("run.exe", "application/x-msdownload"));
});

test("checks match the database rules", () => {
  const growth = { types: ["gsheet", "gdrive", "link", "pdf"], minFiles: 0, driveLink: true, evidence: true };
  assert.match(checkSubmission([], growth), /at least one/);
  assert.match(checkSubmission([{ kind: "link", url: "https://x.y" }], growth), /Drive link/);
  assert.match(checkSubmission([{ kind: "gsheet", url: "http://docs.google.com/x" }], growth), /https/);
  assert.match(checkSubmission([{ kind: "text", text: "done" }], growth), /doesn't accept/);
  assert.equal(checkSubmission([{ kind: "gsheet", url: "https://docs.google.com/spreadsheets/d/1" }], growth), null);
  const creative = { types: ["gdrive", "link", "image", "pdf", "file"], minFiles: 2, driveLink: true, evidence: true };
  assert.match(checkSubmission([{ kind: "gdrive", url: "https://drive.google.com/drive/folders/1" }, { kind: "image", url: "https://drive.google.com/file/d/2" }], creative), /at least 2 files/);
  const open = { types: [], minFiles: 0, driveLink: false, evidence: false };
  assert.equal(checkSubmission([{ kind: "text", text: "Minutes sent to everyone" }], open), null);
  assert.match(checkSubmission([{ kind: "text", text: "x" }], { ...open, evidence: true }), /evidence/);
});

test("lifecycle labels", () => {
  const base = { status: "Ready", review_state: "none", submission_required: true, started_at: null };
  assert.equal(lifecycle(base), "Assigned");
  assert.equal(lifecycle({ ...base, status: "In Progress", started_at: "x" }), "Started");
  assert.equal(lifecycle({ ...base, status: "In Review", review_state: "submitted" }), "Under review");
  assert.equal(lifecycle({ ...base, status: "In Progress", review_state: "revision_requested" }), "Revision requested");
  assert.equal(lifecycle({ ...base, status: "Done", review_state: "approved" }), "Approved");
  assert.equal(lifecycle({ ...base, status: "Done", submission_required: false }), "Completed");
});

test("the report template has all 13 sections and escapes names", () => {
  const html = renderReportHtml({ reference: "HQ-RPT-2026-001", division: "Growth", department: "Growth Department", manager: "A <b>", reviewer: "Arba", due: "30 Nov 2026", taskId: "TSK-0300", createdOn: "29 Nov 2026" });
  for (let i = 1; i <= 13; i++) assert.ok(html.includes(`>${i}. `), `section ${i}`);
  assert.ok(html.includes("A &lt;b&gt;"));
  assert.ok(html.includes("Benchmark research") && html.includes("One practical example or output"));
});
