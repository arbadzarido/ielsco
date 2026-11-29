// IELSco Division Workflow & Company OS Improvement Report: the master text. Rendered to HTML and converted by Drive
// into a Google Doc, one copy per Manager (route /os/api/tasks/[id]/report-doc). The structure follows the HQ General
// Document template (document control table, numbered sections, grey instruction boxes). Instructions and examples
// show what a good answer looks like without dictating it: every Manager writes their own analysis.

export const REPORT_TEMPLATE_KEY = "division-workflow-report";
export const REPORT_TEMPLATE_TITLE = "IELSco Division Workflow & Company OS Improvement Report";

export interface ReportContext { reference: string; division: string; department: string; manager: string; reviewer: string; due: string; taskId: string; createdOn: string }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const note = (html: string) => `<table style="width:100%;border-collapse:collapse;margin:6px 0 10px"><tr><td style="background:#F3F5F7;border-left:4px solid #577B90;padding:8px 10px;font-size:10pt;color:#3A4B60">${html}</td></tr></table>`;
const example = (html: string) => `<p style="font-size:9.5pt;color:#6B7A8C"><i>Example (illustration only, write your own):</i> ${html}</p>`;
const grid = (head: string[], rows = 3) => `<table style="width:100%;border-collapse:collapse;font-size:10pt" border="1" cellpadding="5">
<tr style="background:#304156;color:#ffffff">${head.map((h) => `<th style="text-align:left">${esc(h)}</th>`).join("")}</tr>
${Array.from({ length: rows }, () => `<tr>${head.map(() => "<td>&nbsp;</td>").join("")}</tr>`).join("\n")}</table>`;
const h1 = (n: number, t: string) => `<h2 style="color:#304156;font-size:14pt;margin-top:18px">${n}. ${esc(t)}</h2>`;
const h2 = (t: string) => `<h3 style="color:#577B90;font-size:11.5pt">${esc(t)}</h3>`;
const answer = `<p>&nbsp;</p><p>&nbsp;</p>`;

export function renderReportHtml(c: ReportContext): string {
  return `<html><head><meta charset="utf-8"></head><body style="font-family:Arial;font-size:11pt;color:#1F2B3A">
<p style="font-size:9pt;color:#6B7A8C">IELSco HQ · Internal</p>
<h1 style="color:#304156;font-size:20pt;margin-bottom:2px">${esc(REPORT_TEMPLATE_TITLE)}</h1>
<p style="color:#577B90;font-size:12pt;margin-top:0">${esc(c.division)} Division · ${esc(c.manager)}</p>
<table style="width:100%;border-collapse:collapse;font-size:10pt" border="1" cellpadding="5">
<tr><td style="width:28%;background:#F3F5F7"><b>Reference</b></td><td>${esc(c.reference)}</td></tr>
<tr><td style="background:#F3F5F7"><b>Division / Department</b></td><td>${esc(c.division)} · ${esc(c.department)}</td></tr>
<tr><td style="background:#F3F5F7"><b>Manager (author)</b></td><td>${esc(c.manager)}</td></tr>
<tr><td style="background:#F3F5F7"><b>Reviewer</b></td><td>${esc(c.reviewer)}</td></tr>
<tr><td style="background:#F3F5F7"><b>Deadline</b></td><td>${esc(c.due)}, 23:59 WIB · Company OS task ${esc(c.taskId)}</td></tr>
<tr><td style="background:#F3F5F7"><b>Status</b></td><td>Draft (change to "Submitted" when you submit it in Company OS)</td></tr>
<tr><td style="background:#F3F5F7"><b>Created</b></td><td>${esc(c.createdOn)}</td></tr>
</table>
${note(`<b>How to use this document.</b> Write in your own words, in English, Indonesian or another language you are comfortable with. Replace every grey box and example with your own answer; delete what does not apply. Evidence beats opinion: link files, screenshots, archives and data. When you are done, open the task in Company OS and choose <b>Submit work</b> with this document's link. Your reviewer approves it or asks for a revision there.`)}

${h1(1, "Division and Manager information")}
${note("Who you are, what the division is responsible for today, who works with you, and how many hours a week the division realistically has.")}
<table style="width:100%;border-collapse:collapse;font-size:10pt" border="1" cellpadding="5">
${["Division scope (one paragraph)", "Projects the division works on now", "People in the division and their roles", "Realistic hours per week", "Your time in the role (start date)"].map((k) => `<tr><td style="width:34%;background:#F3F5F7">${k}</td><td>&nbsp;</td></tr>`).join("\n")}
</table>

${h1(2, "Current workflow overview")}
${note("Describe how work actually flows in your division today, from request to delivered output: who asks, where it is recorded, who decides, how it is reviewed, where the file ends up. Include the tools you use (Company OS, Drive, WhatsApp, Sheets, Figma…).")}
${example("“Requests arrive by WhatsApp; I log them in a Sheet; the designer works in Figma; approval happens in the group chat; finals are sent as images, so the source files are often lost.”")}
${answer}

${h1(3, "Benchmark research")}
${note("Study several sources, successful and unsuccessful: previous IELSco batches (especially Batch 1–3), IELSco archives, organisations or workplaces you have been part of, other companies, communities, startups or programmes, and tools you have used. Quality over quantity, but show broad research and real comparison, not one or two examples.")}
${grid(["Source", "Workflow", "Intended goal", "What worked", "What did not work", "Why", "Lesson for IELSco"], 6)}
${example("Batch 2 weekly content sprint · one brief per post in a shared Sheet · faster approvals · clear owner per post · no link to final files · approvals stayed in chat · brief and approval must live on the same record.")}

${h1(4, "IELSco best case analysis")}
${note("What worked well in previous IELSco batches? Which workflows were efficient? Name the batch, the workflow and the evidence (files, numbers, dates).")}
${grid(["Batch / period", "Workflow", "Evidence", "Why it worked", "Keep, adapt or scale?"], 4)}

${h1(5, "IELSco worst case analysis")}
${note("What did not work: delays, confusion, unnecessary coordination, abandoned or underused processes, low participation. Be objective and separate the three cases below: the previous batch was not fully active, so look at older batches too.")}
${grid(["Workflow", "Problem and its cause", "Fundamentally ineffective / good but poorly implemented / not used enough to judge", "What would fix it"], 4)}

${h1(6, "Current Company OS feedback")}
${note("Explore the Company OS (your department page, division Workflow and Guide tabs, Tasks, Project dashboards, Handbook, Documents). For each point, explain the problem and the outcome you want, not only a feature request.")}
${grid(["What works", "What does not work", "Missing", "Too complicated", "Should be automated", "Should be redesigned"], 3)}
${example("“Missing: a place to see which partner confirmed a story upload. Today I ask in chat. Outcome I want: Growth sees confirmation and the proof link on the calendar item.”")}

${h1(7, "Proposed future workflow")}
${note("How should your division operate in the next IELSco period? Describe the recommended workflow step by step, who does each step, and where each step is recorded.")}
${h2("7.1 Recommended workflow (step by step)")}${answer}
${h2("7.2 Required information and data fields")}${answer}
${h2("7.3 Required documents and SOPs")}${answer}
${h2("7.4 KPIs and tracking")}${note("Which measures tell you the division is working? Use the KPI IDs from your Guide where they fit. No targets are set until a founder sets them.")}${answer}

${h1(8, "Required workspace tabs and features")}
${note("What should your division workspace in Company OS contain? List tabs or sections, what each shows, and who uses it.")}
${grid(["Tab or section", "What it shows or does", "Who uses it", "Priority (must / should / later)"], 5)}

${h1(9, "Automation opportunities")}
${note("What happens repeatedly and could be done by the system? For each: the trigger, what should happen automatically, and how you would know it worked.")}
${grid(["Trigger", "What should happen automatically", "Benefit", "Risk or check needed"], 4)}

${h1(10, "Cross-division workflow")}
${note("Which divisions do you depend on, and which depend on you? Describe the hand-offs: what is handed over, in what form, by when, and how both sides know it happened.")}
${grid(["With division", "What you give", "What you receive", "Hand-off record (where)", "Current problem"], 4)}

${h1(11, "One practical example or output")}
${note("Produce at least one real, usable output that shows your proposed workflow working, and link it here (and in your submission). For example: Growth, a sample content calendar; Marketing, a pillar framework and content brief; Creative, a reusable design or production template; Operations, a project execution dashboard or checklist; People, a recruitment screening tracker or delegate service workflow; Business, a partnership pipeline and outreach framework.")}
<p><b>Link to the output:</b> &nbsp;</p>
<p><b>How it demonstrates the workflow:</b></p>${answer}

${h1(12, "Recommended implementation priorities")}
${note("What should be implemented first, second and third? Keep it realistic for the next four weeks and for the December 2026 – August 2027 period.")}
${grid(["Priority", "What", "Why now", "Owner", "Needs from others"], 3)}

${h1(13, "Final recommendations")}
${note("Your three most important recommendations for the founders, and any decision you need from them.")}
${answer}

<p style="font-size:9pt;color:#6B7A8C;margin-top:24px">${esc(REPORT_TEMPLATE_TITLE)} · Company OS template ${REPORT_TEMPLATE_KEY} v1 · IELSco HQ · Internal</p>
</body></html>`;
}
