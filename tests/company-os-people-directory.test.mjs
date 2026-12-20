// Organization & People Directory helpers (src/lib/os/people-directory.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOrgChart, directReports, displayName, withApprentices, filterDirectory, instagramHandle, missingFields, nameLines, normalizeSocial } from "../src/lib/os/people-directory.ts";

const P = (person_id, full_name, org_role, title, manager_person_id, o = {}) => ({
  person_id, full_name, preferred_name: null, org_role, status: "active", title, manager_person_id, work_email: null, bio: null,
  linkedin_url: null, instagram_url: null, photo_path: null, account_photo_url: null, ...o,
});
// The structure in production on 17 Dec 2026 (ids and titles from os_people / os_person_profiles).
const rows = [
  P("PPL-0001", "Arbadza Rido Adzariyat", "founder", "Chief Executive Officer", null),
  P("PPL-0002", "Muhammad Farrel Alrezky", "founder", "Chief Operating Officer", "PPL-0001"),
  P("PPL-0003", "Diandra Paramita Chairunisa", "manager", "Growth Manager", "PPL-0001"),
  P("PPL-0004", "Shafira Ramadhani", "manager", "Partnership Manager", "PPL-0002"),
  P("PPL-0005", "Ramdhani Purbo", "manager", "Creative Manager", "PPL-0001"),
  P("PPL-0006", "Nashwa Maulida Yasmine", "manager", "People Manager", "PPL-0002"),
  P("PPL-0007", "Renita Keisya Abidin", "manager", "Operations Manager", "PPL-0002"),
  P("PPL-0008", "Rasya Dewina Zulfa", "manager", "Marketing Manager", "PPL-0001"),
  P("PPL-0100", "New Associate", "member", "Graphic Designer", "PPL-0005", { status: "onboarding" }),
  P("PPL-0101", "Floating Person", "member", null, null),
];
const ms = [
  { person_id: "PPL-0003", division_id: "DIV-03", is_manager: true }, { person_id: "PPL-0004", division_id: "DIV-06", is_manager: true },
  { person_id: "PPL-0005", division_id: "DIV-04", is_manager: true }, { person_id: "PPL-0006", division_id: "DIV-05", is_manager: true },
  { person_id: "PPL-0007", division_id: "DIV-02", is_manager: true }, { person_id: "PPL-0008", division_id: "DIV-10", is_manager: true },
  { person_id: "PPL-0008", division_id: "DIV-03", is_manager: false }, { person_id: "PPL-0100", division_id: "DIV-04", is_manager: false },
  { person_id: "PPL-9999", division_id: "DIV-04", is_manager: false }, // not on the directory (e.g. offboarded): ignored
];

test("org chart: CEO first, then the COO who reports to the CEO", () => {
  assert.deepEqual(buildOrgChart(rows, ms).leadership, ["PPL-0001", "PPL-0002"]);
});

test("departments and divisions follow the HQ structure with real managers and leads", () => {
  const c = buildOrgChart(rows, ms);
  const ops = c.departments.find((d) => d.key === "operations");
  const gro = c.departments.find((d) => d.key === "growth");
  assert.deepEqual(ops.divisions.map((d) => d.name), ["Operations", "Business", "People"]);
  assert.deepEqual(gro.divisions.map((d) => d.name), ["Growth", "Marketing", "Creative"]);
  assert.deepEqual(ops.leadIds, ["PPL-0002"]);
  assert.deepEqual(gro.leadIds, ["PPL-0001"]);
  const creative = gro.divisions.find((d) => d.code === "CRE");
  assert.deepEqual(creative.managers, ["PPL-0005"]);
  assert.deepEqual(creative.members, ["PPL-0100"]);
  assert.deepEqual(gro.divisions.find((d) => d.code === "GRO").members, ["PPL-0008"]);
});

test("people with no division are listed, not dropped", () => {
  assert.deepEqual(buildOrgChart(rows, ms).unassigned, ["PPL-0101"]);
});

test("department lead falls back to the named founder when no manager reports to one", () => {
  const flat = rows.map((r) => (r.org_role === "manager" ? { ...r, manager_person_id: null } : r));
  const c = buildOrgChart(flat, ms);
  assert.deepEqual(c.departments.find((d) => d.key === "operations").leadIds, ["PPL-0002"]);
  assert.deepEqual(c.departments.find((d) => d.key === "growth").leadIds, ["PPL-0001"]);
});

test("search and filters", () => {
  const ids = (f) => filterDirectory(rows, ms, f).map((r) => r.person_id);
  assert.deepEqual(ids({ q: "creative" }), ["PPL-0005", "PPL-0100"]);
  assert.deepEqual(ids({ q: "graphic des" }), ["PPL-0100"]);
  assert.deepEqual(ids({ department: "operations" }), ["PPL-0004", "PPL-0006", "PPL-0007"]);
  assert.deepEqual(ids({ division: "DIV-03" }), ["PPL-0003", "PPL-0008"]);
  assert.deepEqual(ids({ team: "mine", me: "PPL-0002" }), ["PPL-0004", "PPL-0006", "PPL-0007"]);
  assert.deepEqual(directReports(rows, "PPL-0005").map((r) => r.person_id), ["PPL-0100"]);
});

test("names: preferred name first, full name kept", () => {
  const r = { full_name: "Muhammad Farrel Alrezky", preferred_name: "Farrel" };
  assert.equal(displayName(r), "Farrel");
  assert.deepEqual(nameLines(r), ["Farrel", "Muhammad Farrel Alrezky"]);
  assert.deepEqual(nameLines({ full_name: "Ramdhani Purbo", preferred_name: "  " }), ["Ramdhani Purbo", null]);
});

test("social links are normalised like the database does", () => {
  assert.deepEqual(normalizeSocial("instagram", "@iels.co"), { ok: true, value: "https://www.instagram.com/iels.co/" });
  assert.deepEqual(normalizeSocial("linkedin", "linkedin.com/in/someone?utm=x"), { ok: true, value: "https://linkedin.com/in/someone" });
  assert.deepEqual(normalizeSocial("linkedin", " "), { ok: true, value: null });
  assert.equal(normalizeSocial("linkedin", "https://evil.test/in/x").ok, false);
  assert.equal(normalizeSocial("instagram", "not a handle!").ok, false);
  assert.equal(instagramHandle("https://www.instagram.com/iels.co/"), "@iels.co");
});

test("missing profile fields", () => {
  assert.deepEqual(missingFields(rows[0]), ["photo", "bio", "LinkedIn", "Instagram"]);
  assert.deepEqual(missingFields({ ...rows[0], account_photo_url: "https://x", bio: "b", linkedin_url: "l", instagram_url: "i" }), []);
});

test("apprentices are placed in their apprenticeship division as team members, after associates", () => {
  const appr = [...rows,
    P("PPL-0200", "Ayu Apprentice", "apprentice", "Graphic Designer", "PPL-0005", { division_id: "DIV-04" }),
    P("PPL-0201", "Budi Apprentice", "apprentice", "Content Writer", "PPL-0008", { division_id: "DIV-10" }),
    P("PPL-0202", "No Division Apprentice", "apprentice", null, null, { division_id: null })];
  const all = withApprentices(appr, ms);
  assert.equal(all.length, ms.length + 2);
  assert.ok(all.every((m) => !(m.person_id.startsWith("PPL-02") && m.is_manager)));
  const c = buildOrgChart(appr, all);
  const cre = c.departments.flatMap((d) => d.divisions).find((d) => d.code === "CRE");
  assert.deepEqual(cre.members, ["PPL-0100", "PPL-0200"]);
  assert.deepEqual(c.departments.flatMap((d) => d.divisions).find((d) => d.code === "MKT").members, ["PPL-0201"]);
  assert.ok(c.unassigned.includes("PPL-0202"));
  // No duplicate when an apprentice is already a division member.
  assert.equal(withApprentices(appr, [...ms, { person_id: "PPL-0200", division_id: "DIV-04", is_manager: false }]).filter((m) => m.person_id === "PPL-0200").length, 1);
});
