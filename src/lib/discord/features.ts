// Elco AI's community features on IELS Circle: Daily Roast, Speaking Club co-host (/topic, /recap), Elco Streak,
// opportunity drops and /duel. Everything here is server-only (bot token, service-role database).
import type { SupabaseClient } from "@supabase/supabase-js";
import { discord, discordConfig } from "./api";
import { elcoGenerate, isFallback, type Audio } from "./persona";

export const SITE = "https://www.ielsco.com";
export const NO_PINGS = { parse: [] as string[] };

// ---------------------------------------------------------------------------------------------------------------
// Daily Roast
// ---------------------------------------------------------------------------------------------------------------

/** Fallback prompts (IELTS Speaking Part 1–3 style) for when the model is down. */
export const ROAST_BANK = [
  "Describe a place in your city that tourists usually miss. Why should they go?",
  "What's a skill you taught yourself? How did you learn it?",
  "Do you think social media makes people more or less confident? Why?",
  "Talk about a time you changed your mind about something important.",
  "If you could study abroad anywhere, where would you go and why?",
  "Describe a teacher who influenced you. What did they do differently?",
  "Is it better to work for a big company or a small startup? Explain.",
  "What's a tradition from your country that you'd like the world to know about?",
  "Describe your perfect weekend. Be specific.",
  "Should students be allowed to use AI for homework? Defend your answer.",
  "Talk about a book, film or series that stuck with you. Why?",
  "What would you change about your city's public transport?",
  "Describe a time you had to speak English when you were nervous.",
  "Are online friendships as real as offline ones?",
];

export function jakartaDate(d = new Date()): string {
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Today's roast prompt (posted by the daily cron), else the most recent one, else one from the bank. */
export async function currentRoastPrompt(db: SupabaseClient | null): Promise<string> {
  if (db) {
    const { data } = await db.from("discord_posts").select("content").eq("kind", "roast").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (data?.content) return data.content;
  }
  return ROAST_BANK[Number(jakartaDate().replace(/-/g, "")) % ROAST_BANK.length];
}

export function roastInstruction(question: string, answer: string, hasAudio: boolean): string {
  return [
    `Today's Daily Roast speaking question: "${question}"`,
    hasAudio
      ? "The member sent a voice note answering it (attached). Listen to it. First write a short transcript line starting with 'You said:' (max 30 words, trimmed)."
      : `The member's written answer: "${answer.slice(0, 1200)}"`,
    "Give feedback in Elco's voice, Discord-short, in this shape:",
    "**Band vibe:** a rough IELTS-style band (e.g. 6.0) with one playful line. Say it's a vibe check, not an official score.",
    "**Glow:** one specific thing they did well.",
    "**Fix:** the single most useful correction, showing the better version.",
    "**Level up:** one natural phrase or word they could use next time.",
    "Keep the roast about the English, never about the person. Max 120 words.",
  ].join("\n");
}

const AUDIO_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

/** Downloads a Discord voice-note attachment for the model. Returns null for anything that isn't a small audio file. */
export async function fetchAudio(att: { url?: string; content_type?: string; size?: number } | undefined): Promise<Audio | null> {
  if (!att?.url || !(att.content_type ?? "").startsWith("audio/") || (att.size ?? 0) > MAX_AUDIO_BYTES) return null;
  let url: URL;
  try {
    url = new URL(att.url);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !AUDIO_HOSTS.has(url.hostname)) return null;
  const res = await fetch(url, { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_AUDIO_BYTES) return null;
  return { mimeType: (att.content_type ?? "audio/ogg").split(";")[0], data: buf.toString("base64") };
}

// ---------------------------------------------------------------------------------------------------------------
// Speaking Club co-host
// ---------------------------------------------------------------------------------------------------------------

const TOPIC_FALLBACK: Record<string, string[]> = {
  beginner: ["What did you eat today? Was it good?", "What's your favourite place in your house?", "What do you do after school or work?"],
  intermediate: ["What's a hobby you'd start if you had more time?", "Would you rather live in a big city or a small town?", "What's the best advice you've ever got?"],
  advanced: ["Should universities be free? Who should pay?", "Is it ethical to use AI to write job applications?", "Does tourism help or hurt local culture?"],
};

export function topicInstruction(level: string, theme: string): string {
  return [
    `A Speaking Club host needs conversation prompts for a ${level} English voice room${theme ? ` about "${theme.slice(0, 80)}"` : ""}.`,
    "Give exactly 3 numbered prompts that get people talking (open questions, no yes/no), each with one short follow-up in italics.",
    "Add one 'icebreaker' line at the top in Elco's voice. Max 110 words. Use vocabulary that fits the level.",
  ].join("\n");
}

export function topicFallback(level: string): string {
  return ["alright hosts, here's your cheat sheet 📝", ...(TOPIC_FALLBACK[level] ?? TOPIC_FALLBACK.intermediate).map((q, i) => `${i + 1}. ${q}`)].join("\n");
}

export function recapInstruction(words: string, topic: string): string {
  return [
    `The Speaking Club just ended${topic ? ` (topic: "${topic.slice(0, 80)}")` : ""}. The host noted these words/phrases from the session: ${words.slice(0, 500)}`,
    "Write the session recap for the channel: a one-line hype intro, then for each word (max 8): **word** – a simple meaning – one natural example sentence.",
    "End with one line inviting people to the next session. Max 180 words.",
  ].join("\n");
}

// ---------------------------------------------------------------------------------------------------------------
// Elco Streak (needs both Discord and Elco linked to the member's IELSco account)
// ---------------------------------------------------------------------------------------------------------------

export type Streak = { linked: boolean; elco: boolean; level?: string | null; practice30?: number; lastActive?: string | null; focus?: string[] };

const LEVEL: Record<string, string> = { beginner: "Beginner", elementary: "Elementary", intermediate: "Intermediate", upper_intermediate: "Upper-intermediate", advanced: "Advanced" };

export async function streakFor(db: SupabaseClient, discordUserId: string): Promise<Streak> {
  const { data: link } = await db.from("discord_links").select("user_id").eq("discord_user_id", discordUserId).maybeSingle();
  if (!link) return { linked: false, elco: false };
  const { data: s } = await db
    .from("elco_learning_summaries")
    .select("level_estimate, practice_count_30d, last_active_at, focus_skills")
    .eq("ielsco_user_id", link.user_id)
    .maybeSingle();
  if (!s) return { linked: true, elco: false };
  return { linked: true, elco: true, level: s.level_estimate ? LEVEL[s.level_estimate] ?? s.level_estimate : null, practice30: s.practice_count_30d ?? 0, lastActive: s.last_active_at, focus: s.focus_skills ?? [] };
}

export function streakLine(s: Streak): string {
  const n = s.practice30 ?? 0;
  const vibe = n >= 20 ? "ok you're actually cracked 🔥" : n >= 8 ? "solid grind, respect 💪" : n >= 1 ? "warming up. I see you 👀" : "0 sessions?? the app misses you 🥲";
  const days = s.lastActive ? Math.floor((Date.now() - new Date(s.lastActive).getTime()) / 86_400_000) : null;
  return [
    `**Elco Streak** ${vibe}`,
    `• Practice sessions (30 days): **${n}**`,
    s.level ? `• Level estimate: **${s.level}**` : null,
    s.focus?.length ? `• Working on: ${s.focus.slice(0, 3).join(", ")}` : null,
    days !== null ? `• Last practice: ${days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} ago`}` : null,
  ].filter(Boolean).join("\n");
}

// ---------------------------------------------------------------------------------------------------------------
// Posting on its own (daily cron)
// ---------------------------------------------------------------------------------------------------------------

type Channel = { id: string; name: string; type: number };

export async function channelId(name: string): Promise<string | null> {
  const { guildId } = discordConfig();
  const channels = await discord<Channel[]>(`/guilds/${guildId}/channels`);
  return channels.find((c) => c.type === 0 && c.name === name)?.id ?? null;
}

export async function postMessage(channel: string, body: Record<string, unknown>): Promise<string> {
  const msg = await discord<{ id: string }>(`/channels/${channel}/messages`, { method: "POST", body: { allowed_mentions: NO_PINGS, ...body } });
  return msg.id;
}

function linkButton(label: string, url: string) {
  return [{ type: 1, components: [{ type: 2, style: 5, label, url }] }];
}

/** Posts today's roast prompt once per Jakarta date. */
export async function postDailyRoast(db: SupabaseClient, channel: string): Promise<string> {
  const date = jakartaDate();
  const { data: done } = await db.from("discord_posts").select("id").eq("kind", "roast").eq("ref", date).maybeSingle();
  if (done) return "already";
  const { data: recent } = await db.from("discord_posts").select("content").eq("kind", "roast").order("created_at", { ascending: false }).limit(20);
  const used = new Set((recent ?? []).map((r) => r.content));
  let prompt = (await elcoGenerate(
    `Write ONE fresh IELTS-style speaking question for young adults in Southeast Asia (students, early career). Fun but answerable in 30–60 seconds. Output only the question, no quotes. Avoid these: ${[...used].slice(0, 10).join(" | ")}`,
    { maxTokens: 80, temperature: 1 },
  )).replace(/^["“]|["”]$/g, "").trim();
  if (isFallback(prompt) || !prompt.endsWith("?") || prompt.length > 220 || used.has(prompt)) prompt = ROAST_BANK.find((q) => !used.has(q)) ?? ROAST_BANK[0];
  const content = [
    "🔥 **DAILY ROAST** 🔥",
    `> ${prompt}`,
    "Answer with `/roast` (type it, or attach a voice note 🎙️) and I'll give you a band vibe, one glow and one fix. No mercy. Ok a little mercy.",
  ].join("\n");
  const id = await postMessage(channel, { content });
  await db.from("discord_posts").insert({ kind: "roast", ref: date, content: prompt, channel_id: channel, message_id: id });
  return "posted";
}

/** Drops one published opportunity a day (nearest open deadline first), each only once. */
export async function postOpportunityDrop(db: SupabaseClient, channel: string): Promise<string> {
  const { data: dropped } = await db.from("discord_posts").select("ref").eq("kind", "opportunity");
  const done = new Set((dropped ?? []).map((r) => r.ref));
  const today = jakartaDate();
  const { data: opps } = await db
    .from("opportunities")
    .select("slug, title, organizer, summary, deadline, funding")
    .eq("status", "published")
    .or(`deadline.is.null,deadline.gte.${today}`)
    .order("deadline", { ascending: true, nullsFirst: false })
    .limit(50);
  const opp = (opps ?? []).find((o) => !done.has(o.slug));
  if (!opp) return "none";
  const rawHook = await elcoGenerate(
    `Write a 1–2 sentence hook (max 35 words) to make young people click on this opportunity. Playful, a bit sarcastic, no invented facts, no dates or money unless given here, and no links or URLs (a button with the link is added below). Title: ${opp.title}. Organizer: ${opp.organizer ?? ""}. Summary: ${(opp.summary ?? "").slice(0, 400)}. Funding: ${opp.funding ?? ""}.`,
    { maxTokens: 90 },
  );
  const cleaned = rawHook.replace(/<?https?:\/\/\S+>?/g, "").replace(/\s{2,}/g, " ").trim();
  const hook = isFallback(rawHook) || cleaned.length < 10 ? "this one's actually good. go look before the deadline sneaks up on you 👀" : cleaned;
  const deadline = opp.deadline ? `\n⏰ Deadline: **${new Date(`${opp.deadline}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}**` : "";
  const url = `${SITE}/opportunities/${encodeURIComponent(opp.slug)}`;
  const content = [`📢 **OPPORTUNITY DROP:** ${opp.title}${opp.organizer ? ` · ${opp.organizer}` : ""}`, hook, `${deadline}`, "Details, eligibility and how to apply are on IELSco 👇"].filter(Boolean).join("\n");
  const id = await postMessage(channel, { content, flags: 4, components: linkButton("See it on IELSco", url) }); // 4 = no link previews
  await db.from("discord_posts").insert({ kind: "opportunity", ref: opp.slug, content: opp.title, channel_id: channel, message_id: id });
  return "posted";
}

/** Monday shout-out: the linked members who practised most on Elco in the last 30 days (opt-out respected). */
export async function postWeeklyShoutout(db: SupabaseClient, channel: string): Promise<string> {
  const week = jakartaDate();
  const { data: done } = await db.from("discord_posts").select("id").eq("kind", "shoutout").gte("created_at", new Date(Date.now() - 6 * 86_400_000).toISOString()).limit(1);
  if (done?.length) return "already";
  const { data: links } = await db.from("discord_links").select("user_id, discord_user_id").eq("shoutout_opt_out", false);
  if (!links?.length) return "nobody";
  const { data: sums } = await db.from("elco_learning_summaries").select("ielsco_user_id, practice_count_30d").in("ielsco_user_id", links.map((l) => l.user_id)).gt("practice_count_30d", 0).order("practice_count_30d", { ascending: false }).limit(3);
  if (!sums?.length) return "nobody";
  const byUser = new Map(links.map((l) => [l.user_id, l.discord_user_id]));
  const medals = ["🥇", "🥈", "🥉"];
  const lines = sums.map((s, i) => `${medals[i]} <@${byUser.get(s.ielsco_user_id)}>: **${s.practice_count_30d}** practice sessions`);
  const content = [
    "🏆 **ELCO STREAK: weekly shout-out**",
    ...lines,
    "touch grass, but also: respect. Want your name here? Link Elco and Discord in IELSco Settings and get practising. (`/streak hide` if you'd rather stay low-key.)",
  ].join("\n");
  const id = await postMessage(channel, { content, allowed_mentions: { parse: [], users: sums.map((s) => byUser.get(s.ielsco_user_id)).filter(Boolean) } });
  await db.from("discord_posts").insert({ kind: "shoutout", ref: week, content: lines.join("\n").slice(0, 2000), channel_id: channel, message_id: id });
  return "posted";
}

// ---------------------------------------------------------------------------------------------------------------
// /duel
// ---------------------------------------------------------------------------------------------------------------

export function duelPromptInstruction(): string {
  return "Write ONE short, fun speaking prompt two people can each answer in one or two sentences (e.g. 'Convince me to visit your hometown'). Output only the prompt, no quotes, max 18 words.";
}

export const DUEL_FALLBACK = [
  "Convince me to visit your hometown in two sentences.",
  "Describe your morning routine like it's a movie trailer.",
  "Sell me the most boring object in your room.",
  "Explain why your favourite food is objectively the best.",
];

export function duelJudgeInstruction(prompt: string, a: { name: string; answer: string }, b: { name: string; answer: string }): string {
  return [
    `Duel prompt: "${prompt}"`,
    `${a.name}: "${a.answer}"`,
    `${b.name}: "${b.answer}"`,
    "Judge which answer sounds more natural, fluent and fun in English. Announce the winner dramatically in one line, then give each player one specific compliment and one quick fix (show the better version). Max 130 words. Be fair, playful, never mean.",
  ].join("\n");
}
