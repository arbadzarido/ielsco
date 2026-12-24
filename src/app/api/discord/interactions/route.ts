// POST /api/discord/interactions — the Elco AI bot's Interactions Endpoint URL (set in the Discord Developer Portal).
// Discord signs every request with the application's Ed25519 key; anything that fails verification gets 401, which is
// also how Discord checks the endpoint when the URL is saved.
import { NextResponse, after } from "next/server";
import { discordConfig, discordDb, API } from "@/lib/discord/api";
import { verifyDiscordRequest } from "@/lib/discord/verify";
import { elcoGenerate, elcoReply, isFallback } from "@/lib/discord/persona";
import {
  currentRoastPrompt, DUEL_FALLBACK, duelJudgeInstruction, duelPromptInstruction, fetchAudio, recapInstruction,
  roastInstruction, streakFor, streakLine, topicFallback, topicInstruction,
} from "@/lib/discord/features";
import { syncMember } from "@/lib/discord/roles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SITE = "https://www.ielsco.com";
const EPHEMERAL = 64;
const NO_PINGS = { parse: [] as string[] };

type Option = { name: string; value?: string | number | boolean };
type Attachment = { url?: string; content_type?: string; size?: number; filename?: string };
type DUser = { id: string; username: string; global_name?: string | null };
type Interaction = {
  type: number;
  token: string;
  application_id: string;
  guild_id?: string;
  channel_id?: string;
  data?: {
    name: string;
    options?: Option[];
    custom_id?: string;
    resolved?: { attachments?: Record<string, Attachment>; users?: Record<string, DUser>; members?: Record<string, { nick?: string | null }> };
    components?: { components?: { custom_id?: string; value?: string }[] }[];
  };
  member?: { nick?: string | null; user: { id: string; username: string; global_name?: string | null } };
  user?: { id: string; username: string; global_name?: string | null };
};

function reply(content: string, opts: { ephemeral?: boolean; components?: unknown[] } = {}) {
  return NextResponse.json({
    type: 4,
    data: { content, allowed_mentions: NO_PINGS, flags: opts.ephemeral ? EPHEMERAL : 0, ...(opts.components ? { components: opts.components } : {}) },
  });
}

function linkButton(label: string, url: string) {
  return [{ type: 1, components: [{ type: 2, style: 5, label, url }] }];
}

/** Edits the deferred "Elco is thinking…" message. The interaction token itself authorises this call. */
async function followUp(i: Interaction, content: string, extra: Record<string, unknown> = {}) {
  await fetch(`${API}/webhooks/${i.application_id}/${i.token}/messages/@original`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: content.slice(0, 2000), allowed_mentions: NO_PINGS, ...extra }),
  }).catch((e) => console.error("[discord] follow-up failed", e));
}

/** A new message in the same channel, sent through the interaction's webhook (no channel permission needed). */
async function sendFollowUp(i: Interaction, content: string, extra: Record<string, unknown> = {}) {
  await fetch(`${API}/webhooks/${i.application_id}/${i.token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: content.slice(0, 2000), allowed_mentions: NO_PINGS, ...extra }),
  }).catch((e) => console.error("[discord] follow-up failed", e));
}

const DEFER = () => NextResponse.json({ type: 5, data: { allowed_mentions: NO_PINGS } });

function duelButtons(id: string, disabled = false) {
  return [{ type: 1, components: [{ type: 2, style: 1, label: "Answer the duel ⚔️", custom_id: `duel:${id}`, disabled }] }];
}

const HELP = [
  "hi, I'm **Elco** 👋 the resident AI of IELS Circle. Here's what I can do:",
  "• `/ask` ask me anything. English, Circle, your existential crisis, whatever",
  "• `/fix` drop a sentence and I'll fix your English (nicely. mostly.)",
  "• `/link` connect your IELSco account so your roles show up here",
  "• `/sync` refresh your roles after something changed on IELSco",
  "• `/circle` how IELS Circle works and where the next session is",
  "• `/roast` answer today's Daily Roast question (type it or attach a voice note 🎙️) and get a band vibe",
  "• `/duel @someone` English duel. I judge. I'm brutally fair",
  "• `/streak` your Elco practice streak (link Elco + Discord on IELSco first)",
  "• `/topic` and `/recap` for Speaking Club hosts: prompts for the room and a word recap after",
  `Discussions and opportunities live on IELSco: ${SITE}/dashboard/community`,
].join("\n");

const CIRCLE = [
  "**IELS Circle** = free English-speaking community for young people across Southeast Asia 🌏",
  "• Voice rooms here: **Lounge**, **Practice Room** and the **Speaking Club** stage",
  "• Sessions get announced in #announcement, so turn on notifications (or don't, and miss out, your call 🙃)",
  `• Discussions, opportunities and your Circle feed: ${SITE}/dashboard/community`,
  `• About Circle: ${SITE}/circle`,
].join("\n");

export async function POST(request: Request) {
  const cfg = discordConfig();
  const raw = await request.text();
  if (!cfg.publicKey) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  if (!verifyDiscordRequest(cfg.publicKey, request.headers.get("x-signature-ed25519"), request.headers.get("x-signature-timestamp"), raw)) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }
  let i: Interaction;
  try {
    i = JSON.parse(raw) as Interaction;
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  if (i.type === 1) return NextResponse.json({ type: 1 }); // PING
  if (![2, 3, 5].includes(i.type) || !i.data) return reply("I only speak slash commands, sorry 🤷", { ephemeral: true });
  if (i.guild_id !== cfg.guildId) return reply("I only hang out in the IELS Circle server. come say hi: https://discord.gg/apFxnhvhWr", { ephemeral: true });

  const user = i.member?.user ?? i.user;
  const name = (i.member?.nick || user?.global_name || user?.username || "you").slice(0, 64);
  const opt = (key: string) => String(i.data?.options?.find((o) => o.name === key)?.value ?? "").trim();

  if (i.type === 3) return duelButton(i, user);
  if (i.type === 5) return duelModal(i, user);

  switch (i.data.name) {
    case "help":
      return reply(HELP, { ephemeral: true });

    case "circle":
      return reply(CIRCLE, { components: linkButton("Open IELS Circle", `${SITE}/circle`) });

    case "ask":
    case "fix": {
      const text = opt(i.data.name === "ask" ? "question" : "sentence");
      if (!text) return reply("you sent me… nothing. bold move 💀", { ephemeral: true });
      const prompt = i.data.name === "fix"
        ? `Check this English sentence. If it has mistakes, give the corrected version first and explain the fix in one short line. If it's already correct, say so (with some flair). Sentence: "${text}"`
        : text;
      after(async () => {
        const answer = await elcoReply(prompt, name);
        const quoted = `> ${text.replace(/\n+/g, " ").slice(0, 300)}\n`;
        await followUp(i, quoted + answer);
      });
      return NextResponse.json({ type: 5, data: { allowed_mentions: NO_PINGS } });
    }

    case "link":
      return reply(
        "Connect your IELSco account and I'll give you your community roles here (Verified Member, Mentor, Ambassador and friends). It takes like 10 seconds, I timed it ⏱️",
        { ephemeral: true, components: linkButton("Link my IELSco account", `${SITE}/api/discord/oauth/start`) },
      );

    case "sync": {
      if (!user) return reply("can't tell who you are, which is honestly a vibe, but not helpful", { ephemeral: true });
      const db = discordDb();
      if (!db) return reply("my database brain is offline rn 🫠 try again later", { ephemeral: true });
      const { data: link } = await db.from("discord_links").select("user_id").eq("discord_user_id", user.id).maybeSingle();
      if (!link) {
        return reply("you haven't linked your IELSco account yet. use `/link` first, I'm good but I'm not psychic", {
          ephemeral: true,
          components: linkButton("Link my IELSco account", `${SITE}/api/discord/oauth/start`),
        });
      }
      after(async () => {
        const r = await syncMember(db, link.user_id, user.id);
        const msg = r.status === "error"
          ? "something broke while syncing 😵 the team has been told (by the logs, I'm not a snitch)."
          : r.added.length || r.removed.length
            ? `done ✨ ${r.added.length ? `added: ${r.added.join(", ")}. ` : ""}${r.removed.length ? `removed: ${r.removed.join(", ")}.` : ""}`
            : "you're already all synced up. nothing to change, you're perfect (this time).";
        await followUp(i, msg);
      });
      return NextResponse.json({ type: 5, data: { flags: EPHEMERAL } });
    }

    case "roast": {
      const answer = opt("answer");
      const attId = opt("voice");
      const att = attId ? i.data.resolved?.attachments?.[attId] : undefined;
      if (!answer && !att) return reply("roast… what exactly? type an `answer` or attach a `voice` note 🎙️", { ephemeral: true });
      if (att && !(att.content_type ?? "").startsWith("audio/")) return reply("that's not audio bestie. voice notes or audio files only 🎧", { ephemeral: true });
      after(async () => {
        const question = await currentRoastPrompt(discordDb());
        const audio = att ? await fetchAudio(att) : null;
        if (att && !audio && !answer) return followUp(i, "couldn't open that audio 😵 keep it under 8 MB (a normal voice note is fine) and try again.");
        const feedback = await elcoGenerate(roastInstruction(question, answer, Boolean(audio)), { audio: audio ?? undefined, maxTokens: 450 });
        const shown = audio ? "🎙️ *voice answer*" : `> ${answer.replace(/\n+/g, " ").slice(0, 280)}`;
        await followUp(i, `🔥 **${name}** vs today's roast: *${question.slice(0, 200)}*\n${shown}\n\n${feedback}`);
      });
      return DEFER();
    }

    case "topic": {
      const level = opt("level") || "intermediate";
      const theme = opt("theme");
      after(async () => {
        const out = await elcoGenerate(topicInstruction(level, theme), { maxTokens: 350 });
        await followUp(i, `🎤 **Speaking Club prompts** (${level}${theme ? ` · ${theme}` : ""})\n${isFallback(out) ? topicFallback(level) : out}`);
      });
      return DEFER();
    }

    case "recap": {
      const words = opt("words");
      if (!words) return reply("recap of… zero words? iconic, but no 💀", { ephemeral: true });
      after(async () => {
        const out = await elcoGenerate(recapInstruction(words, opt("topic")), { maxTokens: 600 });
        await followUp(i, `📝 **Speaking Club recap**${opt("topic") ? ` · ${opt("topic")}` : ""}\n${out}`);
      });
      return DEFER();
    }

    case "streak": {
      if (!user) return reply("who even are you 👀", { ephemeral: true });
      const db = discordDb();
      if (!db) return reply("my database brain is offline rn 🫠 try again later", { ephemeral: true });
      const hide = i.data.options?.find((o) => o.name === "hide")?.value;
      if (typeof hide === "boolean") {
        const { data: updated } = await db.from("discord_links").update({ shoutout_opt_out: hide }).eq("discord_user_id", user.id).select("user_id");
        if (!updated?.length) return reply("link your IELSco account first (`/link`), then I can hide or show you.", { ephemeral: true });
        return reply(hide ? "done, you're off the weekly shout-out. mysterious. I respect it 🕶️" : "you're back on the weekly shout-out. go get that 🥇", { ephemeral: true });
      }
      const s = await streakFor(db, user.id);
      if (!s.linked) return reply("link your IELSco account first, then I can see your Elco grind 👀", { ephemeral: true, components: linkButton("Link my IELSco account", `${SITE}/api/discord/oauth/start`) });
      if (!s.elco) return reply("your IELSco is linked, but Elco isn't yet. connect it in IELSco Settings → Connected apps and start practising 🎧", { ephemeral: true, components: linkButton("Open IELSco Settings", `${SITE}/dashboard/settings`) });
      return NextResponse.json({ type: 4, data: { content: `**${name}**'s ${streakLine(s)}`, allowed_mentions: NO_PINGS } });
    }

    case "duel": {
      const opponentId = opt("opponent");
      const opponent = i.data.resolved?.users?.[opponentId];
      if (!user || !opponent) return reply("duel who? pick a real person 🤺", { ephemeral: true });
      if (opponent.id === user.id) return reply("dueling yourself is called journaling. pick someone else 😭", { ephemeral: true });
      if ((opponent as DUser & { bot?: boolean }).bot) return reply("bots don't duel. we just judge 😌", { ephemeral: true });
      const db = discordDb();
      if (!db) return reply("my database brain is offline rn 🫠 try again later", { ephemeral: true });
      const opponentName = (i.data.resolved?.members?.[opponentId]?.nick || opponent.global_name || opponent.username).slice(0, 64);
      after(async () => {
        let prompt = (await elcoGenerate(duelPromptInstruction(), { maxTokens: 60, temperature: 1 })).replace(/^["“]|["”]$/g, "").trim();
        if (prompt.length > 160 || prompt.length < 8 || isFallback(prompt)) prompt = DUEL_FALLBACK[Math.floor(Math.random() * DUEL_FALLBACK.length)];
        const { data: duel, error } = await db.from("discord_duels").insert({
          channel_id: i.channel_id ?? "", prompt, challenger_id: user.id, challenger_name: name, opponent_id: opponent.id, opponent_name: opponentName,
        }).select("id").single();
        if (error || !duel) return followUp(i, "the arena broke 😵 try again in a bit.");
        await followUp(i, [
          `⚔️ **ENGLISH DUEL** ⚔️ <@${user.id}> challenges <@${opponent.id}>!`,
          `> ${prompt}`,
          "Both of you: hit the button and answer in one or two sentences. When both answers are in, I judge. No pressure. (pressure.)",
        ].join("\n"), { components: duelButtons(duel.id), allowed_mentions: { parse: [], users: [opponent.id] } });
      });
      return DEFER();
    }

    default:
      return reply("that command is so new even I don't know it yet 👀", { ephemeral: true });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// /duel buttons and answer modals
// ---------------------------------------------------------------------------------------------------------------

type Duel = {
  id: string; prompt: string; status: string; created_at: string;
  challenger_id: string; challenger_name: string | null; challenger_answer: string | null;
  opponent_id: string; opponent_name: string | null; opponent_answer: string | null;
};

const DUEL_TTL_MS = 48 * 3600_000;

async function loadDuel(id: string): Promise<Duel | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const db = discordDb();
  if (!db) return null;
  const { data } = await db.from("discord_duels").select("*").eq("id", id).maybeSingle();
  return (data as Duel | null) ?? null;
}

async function duelButton(i: Interaction, user: DUser | undefined) {
  const id = (i.data?.custom_id ?? "").replace(/^duel:/, "");
  const duel = await loadDuel(id);
  if (!duel || !user) return reply("this duel vanished into the void 🌀", { ephemeral: true });
  if (duel.status !== "open" || Date.now() - new Date(duel.created_at).getTime() > DUEL_TTL_MS) return reply("this duel is over. start a new one with `/duel` ⚔️", { ephemeral: true });
  const side = user.id === duel.challenger_id ? "challenger" : user.id === duel.opponent_id ? "opponent" : null;
  if (!side) return reply("you're not in this duel, bestie. spectators stay in the stands 🍿 (or start your own with `/duel`)", { ephemeral: true });
  if ((side === "challenger" ? duel.challenger_answer : duel.opponent_answer)) return reply("you already answered. no take-backs 😤", { ephemeral: true });
  return NextResponse.json({
    type: 9,
    data: {
      custom_id: `duelans:${duel.id}`,
      title: "Your duel answer",
      components: [{ type: 1, components: [{ type: 4, custom_id: "answer", style: 2, label: duel.prompt.slice(0, 45), placeholder: duel.prompt.slice(0, 100), min_length: 3, max_length: 600, required: true }] }],
    },
  });
}

async function duelModal(i: Interaction, user: DUser | undefined) {
  const id = (i.data?.custom_id ?? "").replace(/^duelans:/, "");
  const answer = (i.data?.components?.[0]?.components?.[0]?.value ?? "").trim().slice(0, 600);
  const db = discordDb();
  const duel = await loadDuel(id);
  if (!db || !duel || !user || !answer) return reply("that answer got lost in the void 🌀 try again", { ephemeral: true });
  if (duel.status !== "open") return reply("too late, this duel is already judged 🏁", { ephemeral: true });
  const side = user.id === duel.challenger_id ? "challenger" : user.id === duel.opponent_id ? "opponent" : null;
  if (!side) return reply("you're not in this duel 🍿", { ephemeral: true });
  const column = side === "challenger" ? "challenger_answer" : "opponent_answer";
  const { data: updated } = await db.from("discord_duels").update({ [column]: answer }).eq("id", duel.id).is(column, null).eq("status", "open").select("*").maybeSingle();
  const d = updated as Duel | null;
  if (!d) return reply("you already answered. no take-backs 😤", { ephemeral: true });
  if (!d.challenger_answer || !d.opponent_answer) {
    return reply(`locked in ✅ waiting for <@${side === "challenger" ? d.opponent_id : d.challenger_id}> to answer… ⏳`, { ephemeral: true });
  }
  // Both answers are in: claim the judging once, then post the verdict as a new message in the channel.
  const { data: claimed } = await db.from("discord_duels").update({ status: "judged", judged_at: new Date().toISOString() }).eq("id", d.id).eq("status", "open").select("id").maybeSingle();
  if (!claimed) return reply("locked in ✅", { ephemeral: true });
  after(async () => {
    const a = { name: d.challenger_name ?? "Challenger", answer: d.challenger_answer ?? "" };
    const b = { name: d.opponent_name ?? "Opponent", answer: d.opponent_answer ?? "" };
    const verdict = await elcoGenerate(duelJudgeInstruction(d.prompt, a, b), { maxTokens: 450 });
    await db.from("discord_duels").update({ verdict: verdict.slice(0, 2000) }).eq("id", d.id);
    await sendFollowUp(i, [
      `🏁 **DUEL RESULTS** · <@${d.challenger_id}> vs <@${d.opponent_id}>`,
      `> ${d.prompt}`,
      `**${a.name}:** ${a.answer.replace(/\n+/g, " ")}`,
      `**${b.name}:** ${b.answer.replace(/\n+/g, " ")}`,
      "",
      verdict,
    ].join("\n"), { allowed_mentions: { parse: [], users: [d.challenger_id, d.opponent_id] } });
  });
  return reply("locked in ✅ both answers are in, judging now… 🧑‍⚖️", { ephemeral: true });
}
