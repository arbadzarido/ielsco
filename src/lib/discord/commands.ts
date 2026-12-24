// Slash commands of the Elco AI bot, registered on the IELS Circle server only (guild commands update instantly).
import { discord, discordConfig } from "./api";

const STRING = 3;
const BOOLEAN = 5;
const USER = 6;
const ATTACHMENT = 11;
const LEVELS = [{ name: "beginner", value: "beginner" }, { name: "intermediate", value: "intermediate" }, { name: "advanced", value: "advanced" }];

export const COMMANDS = [
  { name: "ask", description: "Ask Elco anything (English help, Circle, life advice-ish)", options: [{ type: STRING, name: "question", description: "What do you want to ask?", required: true, max_length: 1000 }] },
  { name: "fix", description: "Elco checks your English sentence and fixes it (with attitude)", options: [{ type: STRING, name: "sentence", description: "The sentence to check", required: true, max_length: 600 }] },
  { name: "link", description: "Connect your IELSco account to get your community roles here" },
  { name: "sync", description: "Refresh your roles from your IELSco account" },
  { name: "circle", description: "How IELS Circle works and where to find the next session" },
  { name: "roast", description: "Answer today's Daily Roast speaking question; Elco scores it (text or voice note)", options: [
    { type: STRING, name: "answer", description: "Your answer, typed (or attach a voice note instead)", required: false, max_length: 1200 },
    { type: ATTACHMENT, name: "voice", description: "A voice note or audio file with your spoken answer (max 8 MB)", required: false },
  ] },
  { name: "topic", description: "Speaking Club co-host: 3 conversation prompts for the voice room", options: [
    { type: STRING, name: "level", description: "Who's in the room?", required: true, choices: LEVELS },
    { type: STRING, name: "theme", description: "Optional theme, e.g. travel, careers, food", required: false, max_length: 80 },
  ] },
  { name: "recap", description: "Speaking Club co-host: turn the session's new words into a recap for everyone", options: [
    { type: STRING, name: "words", description: "Words or phrases from the session, separated by commas", required: true, max_length: 500 },
    { type: STRING, name: "topic", description: "What the session was about (optional)", required: false, max_length: 80 },
  ] },
  { name: "streak", description: "Your Elco practice streak and level (Elco + Discord linked to IELSco)", options: [
    { type: BOOLEAN, name: "hide", description: "Hide (true) or show (false) yourself in the weekly shout-out", required: false },
  ] },
  { name: "duel", description: "Challenge someone to an English duel; Elco judges who sounds more natural", options: [
    { type: USER, name: "opponent", description: "Who are you challenging?", required: true },
  ] },
  { name: "help", description: "What Elco can do" },
];

/** Overwrites the server's command list with COMMANDS (idempotent). */
export async function registerCommands(): Promise<number> {
  const { appId, guildId } = discordConfig();
  if (!appId) throw new Error("DISCORD_APPLICATION_ID is not set");
  const out = await discord<unknown[]>(`/applications/${appId}/guilds/${guildId}/commands`, { method: "PUT", body: COMMANDS });
  return Array.isArray(out) ? out.length : 0;
}
