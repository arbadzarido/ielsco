import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORIES, LEARNING_PATHS, learningPath, progress, sopCodesFor, timeline } from "../src/lib/os/apprenticeship.ts";
import { TOURS, defaultTour, toursFor, visibleSteps } from "../src/lib/os/tours.ts";
import { HELP, contextualHelp, searchArticles, visibleArticles } from "../src/content/os/help.ts";
import { DIVISIONS } from "../src/lib/os/org.ts";

const A = { apprentice: true, manager: false, admin: false };
const S = { apprentice: false, manager: false, admin: false };
const M = { apprentice: false, manager: true, admin: false };
const H = { apprentice: false, manager: true, admin: true };

test("progress counts confirmed steps only, by the seven categories", () => {
  assert.deepEqual(CATEGORIES.map((c) => c.label), ["Company Introduction", "Company OS Tour", "Division Orientation", "Role & Responsibilities", "SOP Review", "Introductory Tasks", "Manager Check-in"]);
  const items = [{ category: "company_intro", completed_at: "t" }, { category: "os_tour", completed_at: null }, { category: "manager_checkin", completed_at: null }, { category: "manager_checkin", completed_at: "t" }];
  const p = progress(items);
  assert.equal(p.percent, 50);
  assert.equal(p.complete, false);
  assert.deepEqual(p.byCategory.map((c) => [c.key, c.done, c.total]), [["company_intro", 1, 1], ["os_tour", 0, 1], ["manager_checkin", 1, 2]]);
  assert.equal(progress([]).complete, false, "an empty checklist is never complete");
});

test("timeline", () => {
  const t = timeline("2027-01-04", "2027-02-01", new Date(2027, 0, 10));
  assert.deepEqual([t.day, t.total, t.left, t.overdue], [7, 28, 21, false]);
  assert.equal(timeline("2027-01-04", "2027-02-01", new Date(2027, 1, 5)).overdue, true);
  assert.equal(timeline(null, null), null);
});

test("every active division has a learning path; SOPs stay within related divisions", () => {
  for (const d of DIVISIONS) assert.ok(LEARNING_PATHS[d.id]?.steps.length >= 3, d.id);
  assert.ok(learningPath("DIV-99").steps.length > 0);
  assert.deepEqual(sopCodesFor("DIV-04"), ["CRE", "MKT"]);
  assert.deepEqual(sopCodesFor("DIV-06"), ["PAR"]);
  assert.deepEqual(sopCodesFor(null), []);
});

test("tours: associate 13 steps, manager 15, apprentice tour for apprentices only", () => {
  assert.equal(TOURS.associate.steps.length, 13);
  assert.equal(TOURS.manager.steps.length, 15);
  assert.equal(defaultTour(A), "apprentice");
  assert.equal(defaultTour(S), "associate");
  assert.equal(defaultTour(M), "manager");
  assert.deepEqual(toursFor(A), ["apprentice"]);
  assert.deepEqual(visibleSteps("manager", A), [], "an apprentice never sees the manager tour");
  assert.deepEqual(visibleSteps("associate", A), []);
});

test("tour steps are filtered by permission and by what is on the page", () => {
  const noRecruit = visibleSteps("manager", M, (t) => t !== "recruitment");
  assert.equal(noRecruit.length, 14);
  assert.ok(!noRecruit.some((s) => s.target === "recruitment"));
  assert.ok(visibleSteps("associate", S).every((s) => !s.need));
  assert.equal(visibleSteps("associate", S, () => false).length, 2, "only the untargeted explainer steps stay when nothing is on the page");
});

test("help is permission-aware", () => {
  const a = visibleArticles(A).map((x) => x.audience);
  assert.ok(a.every((x) => x === "everyone" || x === "apprentice"));
  const s = visibleArticles(S);
  assert.ok(!s.some((x) => ["manager", "admin", "apprentice"].includes(x.audience)));
  assert.ok(visibleArticles(M).some((x) => x.slug === "interview-review"));
  assert.ok(!visibleArticles(M).some((x) => x.audience === "admin"));
  assert.ok(visibleArticles(H).some((x) => x.slug === "people-hr-apprenticeships"));
  for (const sec of ["getting-started", "associate", "manager", "tutorials", "faq", "troubleshooting", "contact"]) assert.ok(HELP.some((x) => x.section === sec), sec);
  assert.ok(new Set(HELP.map((x) => x.slug)).size === HELP.length, "unique slugs");
});

test("help search and contextual links", () => {
  assert.deepEqual(searchArticles(visibleArticles(M), "video play").map((x) => x.slug), ["trouble-video"]);
  assert.equal(searchArticles(visibleArticles(A), "video").length, 0, "manager-only articles don't leak through search");
  assert.equal(contextualHelp("/os/tasks"), "tasks");
  assert.equal(contextualHelp("/os/documents/abc"), "documents");
  assert.equal(contextualHelp("/os/requests"), "requests");
  assert.equal(contextualHelp("/os/recruitment/interviews", "tab=decisions"), "decisions-capacity");
  assert.equal(contextualHelp("/os/w/iels"), "manager-dashboard");
  assert.equal(contextualHelp("/os/finance"), null);
  for (const slug of ["tasks", "documents", "requests", "decisions-capacity", "interview-review", "first-day", "manager-dashboard", "calendar-meetings", "welcome"]) assert.ok(HELP.some((x) => x.slug === slug), slug);
});
