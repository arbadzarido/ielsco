// Company OS redesign (Dec 2026): speaker TOR rendering, people-form minimisation, separated sealing keys, policies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderTorHtml, torTitle, TOR_FIELDS } from "../src/lib/os/speaker-tor.ts";
import { PEOPLE_FIELDS, SEALED_COLUMN } from "../src/lib/os/people-fields.ts";
import { seal, unseal } from "../src/lib/os/seal.ts";
import { POLICIES, POLICY_VERSION } from "../src/lib/os/policies.ts";

test("TOR marks missing facts as to be confirmed instead of inventing them", () => {
  const html = renderTorHtml({ programme: "IELS Insight Series", session_title: "", speaker_name: "Dewi <Test>" }, "2026-12-18");
  assert.match(html, /TERMS OF REFERENCE/);
  assert.match(html, /\[to be confirmed\]/);
  assert.match(html, /Dewi &lt;Test&gt;/, "speaker name is escaped");
  assert.doesNotMatch(html, /<Test>/);
  assert.equal(torTitle({ programme: "P", session_title: "S", speaker_name: "N" }), "TOR — P — S — N");
  assert.ok(TOR_FIELDS.every((f) => f.key !== "speaker_name"), "speaker facts come from the tracker, not the form");
});

test("TOR renders rundown rows and outputs", () => {
  const html = renderTorHtml({ programme: "P", session_title: "S", speaker_name: "N", outputs: "- one\n- two", rundown: "13.00 | 13.15 | Open gate" }, "2026-12-18");
  assert.match(html, /<li>one<\/li>|one<br>two/);
  assert.match(html, /<td>13.00<\/td><td>13.15<\/td><td>Open gate<\/td>/);
});

test("people form: only legal name and WhatsApp are required; no bank or identity fields", () => {
  assert.deepEqual(PEOPLE_FIELDS.filter((f) => f.required).map((f) => f.key), ["legal_name", "phone"]);
  assert.ok(!PEOPLE_FIELDS.some((f) => /bank|account|nik|ktp|passport|religion|health/i.test(f.key + f.label)));
  for (const f of PEOPLE_FIELDS.filter((x) => x.sealed)) assert.ok(SEALED_COLUMN[f.key], `${f.key} has a sealed column`);
  assert.ok(PEOPLE_FIELDS.every((f) => f.why.length > 10), "every field says why it is asked");
});

test("people data is sealed with its own derived key", () => {
  const v = seal("+62 812 0000", "secret", "people-private-v1");
  assert.equal(unseal(v, "secret", "people-private-v1"), "+62 812 0000");
  assert.throws(() => unseal(v, "secret"), "the Drive token key cannot open people data");
});

test("policies are versioned and claim no legal penalty", () => {
  assert.equal(POLICY_VERSION, "2026-12-v1");
  const all = Object.values(POLICIES).flatMap((p) => p.body).join(" ");
  assert.doesNotMatch(all, /criminal|imprisonment|fine of|pidana|penjara/i);
  assert.match(all, /can't stop every screenshot/);
});
