// Slash commands of the Elco AI bot, registered on the IELS Circle server only (guild commands update instantly).
import { discord, discordConfig } from "./api";

const STRING = 3;

export const COMMANDS = [
  { name: "ask", description: "Ask Elco anything (English help, Circle, life advice-ish)", options: [{ type: STRING, name: "question", description: "What do you want to ask?", required: true, max_length: 1000 }] },
  { name: "fix", description: "Elco checks your English sentence and fixes it (with attitude)", options: [{ type: STRING, name: "sentence", description: "The sentence to check", required: true, max_length: 600 }] },
  { name: "link", description: "Connect your IELSco account to get your community roles here" },
  { name: "sync", description: "Refresh your roles from your IELSco account" },
  { name: "circle", description: "How IELS Circle works and where to find the next session" },
  { name: "help", description: "What Elco can do" },
];

/** Overwrites the server's command list with COMMANDS (idempotent). */
export async function registerCommands(): Promise<number> {
  const { appId, guildId } = discordConfig();
  if (!appId) throw new Error("DISCORD_APPLICATION_ID is not set");
  const out = await discord<unknown[]>(`/applications/${appId}/guilds/${guildId}/commands`, { method: "PUT", body: COMMANDS });
  return Array.isArray(out) ? out.length : 0;
}
