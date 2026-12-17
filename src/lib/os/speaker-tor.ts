// Terms of Reference for a speaker, in the structure of IELSco's approved TOR documents (title and theme, About IELS,
// values, the programme, goals, programme concept, audience, timeline, speaker guidelines, rundown, contact). Pure:
// no server-only imports. Facts about the speaker come only from the tracker; anything not recorded is printed as
// "[to be confirmed]" so nobody's details are invented. The result is an editable Google Doc.
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export interface TorInput {
  programme: string; session_title: string; theme?: string; focus?: string; description?: string; outputs?: string;
  date?: string; time?: string; platform?: string; duration?: string; audience?: string; target_size?: string;
  materials?: string; materials_due?: string; rundown?: string; fee_basis?: string;
  speaker_name: string; speaker_position?: string | null; speaker_organization?: string | null; pic_name?: string | null;
}
export const TOR_FIELDS: { key: keyof TorInput; label: string; textarea?: boolean; hint?: string }[] = [
  { key: "session_title", label: "Session title" },
  { key: "theme", label: "Theme" },
  { key: "focus", label: "Focus" },
  { key: "description", label: "What the session is about", textarea: true },
  { key: "outputs", label: "Expected outputs for participants (one per line)", textarea: true },
  { key: "date", label: "Date", hint: "e.g. Saturday, 9 January 2027" },
  { key: "time", label: "Time (WIB)", hint: "e.g. 13.00–14.30 WIB" },
  { key: "platform", label: "Platform / venue", hint: "e.g. Online via Zoom" },
  { key: "duration", label: "Speaker slot", hint: "e.g. 45 minutes + 15 minutes Q&A" },
  { key: "audience", label: "Participants", textarea: true },
  { key: "target_size", label: "Expected participants" },
  { key: "materials", label: "Material guideline for the speaker (one point per line)", textarea: true },
  { key: "materials_due", label: "Slides due to IELS by" },
  { key: "rundown", label: "Rundown (one line per item: start | end | activity)", textarea: true },
];

const TBC = "[to be confirmed]";
const v = (x: string | null | undefined) => (x && x.trim() ? esc(x.trim()) : `<span class="tbc">${TBC}</span>`);
const lines = (x: string | undefined) => (x ?? "").split(/\n+/).map((l) => l.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
const CSS = "body{font-family:Arial,Helvetica,sans-serif;font-size:11pt;line-height:1.45;color:#1b2430} h1{font-size:20pt;margin:0 0 2pt;color:#2F4157} h2{font-size:13pt;margin:16pt 0 4pt;color:#2F4157} h3{font-size:11pt;margin:10pt 0 2pt} p{margin:0 0 6pt} table{border-collapse:collapse;width:100%} td,th{border:1pt solid #c9d1db;padding:4pt 6pt;vertical-align:top;text-align:left} th{background:#eef1f5} .sub{font-size:13pt;color:#3A4B60;margin:0 0 12pt} .tbc{color:#b4690e} .small{font-size:9pt;color:#66768A}";

export function torTitle(i: Pick<TorInput, "programme" | "session_title" | "speaker_name">) {
  return `TOR — ${i.programme} — ${i.session_title || "Session"} — ${i.speaker_name}`;
}

export function renderTorHtml(i: TorInput, generatedOn: string): string {
  const outs = lines(i.outputs), mats = lines(i.materials), run = lines(i.rundown).map((l) => l.split("|").map((c) => c.trim()));
  const ul = (xs: string[]) => (xs.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p>${v(null)}</p>`);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(torTitle(i))}</title><style>${CSS}</style></head><body>`
    + `<h1>TERMS OF REFERENCE</h1><p class="sub"><b>${esc(i.programme)}</b> — ${v(i.session_title)}</p>`
    + `<h2>About IELS</h2><p>IELS (Inclusive English Learning Space) is a student-led platform that connects Indonesian students and young professionals to real-world English learning and global opportunities through a growing and inclusive community.</p>`
    + `<h3>Our Values</h3><ul><li><b>Accessibility</b>, we make global opportunities reachable for all students.</li><li><b>Connectivity</b>, we link learners to impactful people, programs, and platforms.</li><li><b>Inclusivity</b>, we build a space where everyone belongs and thrives.</li><li><b>Community</b>, we support each other and grow stronger together.</li></ul>`
    + `<h2>What is ${esc(i.programme)}?</h2><p>${v(i.description)}</p>`
    + `<h2>Program Concept</h2><table><tr><th style="width:30%">${esc(i.session_title || "Session")}</th><th></th></tr>`
    + `<tr><td>Theme</td><td>${v(i.theme)}</td></tr><tr><td>Focus</td><td>${v(i.focus)}</td></tr><tr><td>Location</td><td>${v(i.platform)}</td></tr>`
    + `<tr><td>Primary output</td><td>${outs.length ? outs.map(esc).join("<br>") : v(null)}</td></tr></table>`
    + `<h2>Speaker</h2><table><tr><td style="width:30%">Name</td><td>${esc(i.speaker_name)}</td></tr><tr><td>Position</td><td>${v(i.speaker_position)}</td></tr><tr><td>Organisation</td><td>${v(i.speaker_organization)}</td></tr><tr><td>Speaker slot</td><td>${v(i.duration)}</td></tr><tr><td>Basis</td><td>${v(i.fee_basis)}</td></tr></table>`
    + `<h2>Target Participants</h2><table><tr><td style="width:30%">Participant profile</td><td>${v(i.audience)}</td></tr><tr><td>Expected participants</td><td>${v(i.target_size)}</td></tr></table>`
    + `<h2>Program Timeline</h2><table><tr><th>Date</th><th>Time</th><th>Event</th></tr><tr><td>${v(i.date)}</td><td>${v(i.time)}</td><td>${esc(i.programme)} — ${v(i.session_title)}</td></tr></table>`
    + `<h2>Guideline for Speaker</h2><h3>Technical rules</h3><ul><li>Please ensure a stable internet connection and good audio/video quality.</li><li>The session is delivered via ${v(i.platform)}.</li><li>Please share your slides with the IELS team by ${v(i.materials_due)}.</li><li>Please join at least 30 minutes before the session starts for a technical check.</li></ul>`
    + `<h3>Material guideline</h3>${ul(mats)}`
    + `<h2>Rundown</h2>${run.length ? `<table><tr><th>Start</th><th>End</th><th>Activity</th></tr>${run.map((r) => `<tr><td>${esc(r[0] ?? "")}</td><td>${esc(r.length > 2 ? r[1] : "")}</td><td>${esc(r.length > 2 ? r.slice(2).join(" | ") : r[1] ?? "")}</td></tr>`).join("")}</table>` : `<p>${v(null)}</p>`}`
    + `<h2>Contact</h2><p>IELS person in charge: ${v(i.pic_name)}. Contact details are shared directly with the speaker.</p>`
    + `<p class="small">Generated from the IELSco Company OS speaker tracker on ${esc(generatedOn)}. Items marked ${TBC} still need confirming with the speaker before this TOR is sent.</p>`
    + `</body></html>`;
}
