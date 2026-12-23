// The Content Brief document, generated from the Company OS form in the structure of the approved master
// HQ-TPL — Content Brief: Carousel & Video (TPL-D23, DOC-0091): 1 Brief card · 2 The idea · 3 Hook · 4 Copy (carousel
// slides or video script) · 5 Caption and posting copy · 6 Platform adaptations · 7 Reference and inspiration ·
// 8 Fact check and approvals. Fields the form doesn't collect keep the template's prompts, so the writer can finish
// them in the Doc. Pure (imported by tests with the .ts extension).

export interface BriefInput {
  id: string; version: number; title: string; brand: string; account: string | null; contentType: string | null; pillar: string | null;
  format: string | null; platform: string | null; copyPic: string | null; creativePic: string | null; requestDate: string; firstCutDue: string | null;
  publishDate: string | null; approver: string | null; objective: string | null; audience: string | null; keyMessage: string | null; hook: string | null;
  cta: string | null; copy: string | null; visual: string | null; references: string | null; assets: string | null; caption: string | null;
  project: string | null; campaign: string | null;
  /** Where it goes: one row per channel and account. */
  channels?: { channel: string; account: string; collab?: string[] | null; status: string; at?: string | null }[] | null; people?: string | null;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const val = (v: string | null | undefined, prompt: string) => (v && v.trim() ? esc(v.trim()).replace(/\n/g, "<br>") : `<span style="color:#8593A3">${esc(prompt)}</span>`);
const row = (k: string, v: string) => `<tr><td style="width:30%;background:#F3F5F7;vertical-align:top"><b>${esc(k)}</b></td><td>${v}</td></tr>`;
const table = (rows: string) => `<table border="1" cellpadding="5" style="width:100%;border-collapse:collapse;font-size:10pt">${rows}</table>`;
const h = (t: string) => `<h2 style="color:#304156;font-size:13pt;margin-top:16px">${esc(t)}</h2>`;

export function briefDocName(id: string, version: number, title: string, brand: string): string {
  const unit = brand === "Elco AI" ? "ELC" : brand === "Joint" ? "HQ" : "IEL";
  return `${unit}-MKT — ${id}: ${title} (Brief v${version}.0)`;
}

export function renderBriefHtml(b: BriefInput): string {
  const video = /reel|video|tiktok/i.test(`${b.format ?? ""} ${b.contentType ?? ""}`);
  return `<html><head><meta charset="utf-8"></head><body style="font-family:Arial;font-size:11pt;color:#1F2B3A">
<p style="font-size:9pt;color:#6B7A8C">COMPANY OS · IELSco &amp; Elco HQ · from TEMPLATE TPL-D23 · ${esc(b.id)} · Brief v${b.version}.0 · ${b.version > 1 ? "REVISION" : "FOR REVIEW"}</p>
<h1 style="color:#304156;font-size:18pt;margin-bottom:2px">Content Brief: ${esc(b.title)}</h1>
<p style="color:#577B90;margin-top:0">${esc(b.brand)} · ${esc(b.format ?? "[Format]")} · ${esc(b.platform ?? "[Platforms]")} · Content ID ${esc(b.id)}</p>
${h("1. Brief card")}
${table([
  row("Content ID", `${esc(b.id)} (same ID as the calendar row and the UTM utm_content)`), row("Working title", esc(b.title)),
  row("Brand / PT", esc(b.brand === "Elco AI" ? "Elco AI (PT Elco Edukasi Berkah Indonesia)" : b.brand === "Joint" ? "Joint Collab" : "IELSco (PT English Space Berkah Indonesia)")),
  row("Account", val(b.account, "[@handle(s) that publish it]")), row("Project / campaign", val([b.project, b.campaign].filter(Boolean).join(" · "), "[Project and campaign]")),
  row("Content type", val(b.contentType, "Core · Supporting · Viral/Relatable · Product · Recruitment")), row("Pillar", val(b.pillar, "[Pillar]")),
  row("Format", val(b.format, "Carousel · Reel/TikTok · Reel only · TikTok only")), row("Platforms", val(b.platform, "Instagram · TikTok · LinkedIn · Threads")),
  row("Copy PIC", val(b.copyPic, "[Name (PPL-ID)]")), row("Creative PIC", val(b.creativePic, "Assigned by the Marketing Manager after approval")),
  row("Request date", esc(b.requestDate)), row("First cut due", val(b.firstCutDue, "Set when Creative is assigned")), row("Publish date", val(b.publishDate, "[YYYY-MM-DD, time WIB]")),
  row("Approver", val(b.approver, "Marketing Manager")), row("Brief status", "Review (Company OS keeps the status and every version)"), row("Version", `v${b.version}.0`),
].join(""))}
${h("2. The idea")}
${table([
  row("Objective", val(b.objective, "Awareness · Engagement · Conversion. One primary.")), row("Target audience", val(b.audience, "[Segment] + the one situation they're in right now")),
  row("Key message", val(b.keyMessage, "[The one thing they should remember]")), row("CTA", val(b.cta, "[One CTA, matched to the objective. Never \"Learn more\".]")),
].join(""))}
${h("3. Hook")}
${table(row("Hook line (exact)", val(b.hook, "[Slide 1 headline, or the first 1 to 3 seconds of the video]")))}
${h(video ? "4B. Video script" : "4A. Carousel copy")}
${table([row(video ? "Script and on-screen text" : "Slide copy (exact, final)", val(b.copy, video ? "[Scene / time · shot · action, dialogue / VO · on-screen text · edit notes]" : "[1 · Hook / 2 … / Last · CTA, with the exact copy for each slide]")),
  row("Visual direction", val(b.visual, "[Layout, images, colour, emphasis per slide or scene]")), row("Required assets", val(b.assets, "[Photos with consent, logos with permission, captures, B-roll]"))].join(""))}
${h("5. Caption and posting copy")}
${table([row("Caption (final)", val(b.caption, "[Full caption. First line = hook + search phrase.]")), row("Hashtags", val(null, "[3 to 5, relevant only]")), row("Alt text", val(null, "[Plain-English description]")),
  row("Link", `<span style="color:#8593A3">[Destination with UTM: utm_content=${esc(b.id)}]</span>`)].join(""))}
${h("6. Platform adaptations")}
${table([...(b.channels?.length
    ? b.channels.map((c) => row(c.channel, c.status === "skipped" ? "Not used" : `Posts from <b>${esc(c.account)}</b>${c.collab?.length ? ` · collab with ${esc(c.collab.join(", "))}` : c.channel === "Instagram" ? " · no collab" : ""}${c.at ? ` · ${esc(new Date(Date.parse(c.at) + 7 * 3_600_000).toISOString().slice(0, 16).replace("T", " "))} WIB` : ""}`))
    : [row("Platforms", val(b.platform, "[Which account posts it on Instagram, TikTok, LinkedIn and Threads? Collab with which account?]"))]),
  row("Real people shown or tagged", val(b.people, "[Names, @handles and consent, or None]"))].join(""))}
${h("7. Reference and inspiration")}
<p>${val(b.references, "[Formats or patterns to study. Describe what to learn; never copy another brand's assets, characters or look.]")}</p>
${h("8. Fact check and approvals")}
${table(row("Claims in this post", "<span style=\"color:#8593A3\">[Claim · source (page, doc, date checked) · VERIFIED / NEEDS VERIFICATION / REMOVE]</span>"))}
<p style="font-size:9.5pt;background:#FDF6CC;padding:6px">BEFORE PUBLISHING Re-check every offer on the live page the same day · consent on file for every identifiable person · real UI only · never call Elco AI an IELSco product · no rankings, guarantees, user counts or testimonials we can't show.</p>
<p style="font-size:9pt;color:#6B7A8C">Generated by Company OS from the brief form. Review, approval and every earlier version are kept on ${esc(b.id)} in Company OS.</p>
</body></html>`;
}
