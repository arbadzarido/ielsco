// POST /api/discord/interactions — the Elco AI bot's Interactions Endpoint URL (set in the Discord Developer Portal).
// Discord signs every request with the application's Ed25519 key; anything that fails verification gets 401, which is
// also how Discord checks the endpoint when the URL is saved.
import { NextResponse, after } from "next/server";
import { discordConfig, discordDb, API } from "@/lib/discord/api";
import { verifyDiscordRequest } from "@/lib/discord/verify";
import { elcoReply } from "@/lib/discord/persona";
import { syncMember } from "@/lib/discord/roles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SITE = "https://www.ielsco.com";
const EPHEMERAL = 64;
const NO_PINGS = { parse: [] as string[] };

type Option = { name: string; value?: string | number | boolean };
type Interaction = {
  type: number;
  token: string;
  application_id: string;
  guild_id?: string;
  data?: { name: string; options?: Option[] };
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
async function followUp(i: Interaction, content: string) {
  await fetch(`${API}/webhooks/${i.application_id}/${i.token}/messages/@original`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: content.slice(0, 2000), allowed_mentions: NO_PINGS }),
  }).catch((e) => console.error("[discord] follow-up failed", e));
}

const HELP = [
  "hi, I'm **Elco** 👋 the resident AI of IELS Circle. Here's what I can do:",
  "• `/ask` ask me anything. English, Circle, your existential crisis, whatever",
  "• `/fix` drop a sentence and I'll fix your English (nicely. mostly.)",
  "• `/link` connect your IELSco account so your roles show up here",
  "• `/sync` refresh your roles after something changed on IELSco",
  "• `/circle` how IELS Circle works and where the next session is",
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
  if (i.type !== 2 || !i.data) return reply("I only speak slash commands, sorry 🤷", { ephemeral: true });
  if (i.guild_id !== cfg.guildId) return reply("I only hang out in the IELS Circle server. come say hi: https://discord.gg/apFxnhvhWr", { ephemeral: true });

  const user = i.member?.user ?? i.user;
  const name = i.member?.nick || user?.global_name || user?.username || "you";
  const opt = (key: string) => String(i.data?.options?.find((o) => o.name === key)?.value ?? "").trim();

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

    default:
      return reply("that command is so new even I don't know it yet 👀", { ephemeral: true });
  }
}
