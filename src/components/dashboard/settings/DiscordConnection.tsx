"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, MessageCircle } from "lucide-react";
import { btnPrimary, btnSecondary, cardGloss } from "../ui";
import { cn } from "@/lib/utils";

type Link = { discord_username: string | null; linked_at: string; last_synced_at: string | null; last_sync_status: string | null };
type State = { s: "loading" } | { s: "hidden" } | { s: "ready"; available: boolean; link: Link | null };

const NOTICE: Record<string, { ok: boolean; text: string }> = {
  linked: { ok: true, text: "Discord is connected. Your community roles are on the IELS Circle server now." },
  linked_not_in_server: { ok: true, text: "Discord is connected. Join the IELS Circle server and type /sync to get your roles." },
  cancelled: { ok: false, text: "Linking was cancelled." },
  expired: { ok: false, text: "That link expired. Please try again." },
  taken: { ok: false, text: "That Discord account is already linked to another IELSco account." },
  failed: { ok: false, text: "Couldn't connect Discord. Please try again in a minute." },
  unavailable: { ok: false, text: "Discord linking isn't available yet." },
  signed_out: { ok: false, text: "Sign in first, then connect Discord." },
};

// IELS Circle Discord link (Elco AI bot). The link lives in a server-only table, so it is read through /api/discord/link.
export function DiscordConnection() {
  const [state, setState] = useState<State>({ s: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/discord/link", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return setState({ s: "hidden" });
    const data = (await res.json()) as { available: boolean; link: Link | null };
    setState(data.available || data.link ? { s: "ready", ...data } : { s: "hidden" });
  }, []);

  useEffect(() => {
    load();
    const status = new URLSearchParams(window.location.search).get("discord");
    if (status && NOTICE[status]) setNotice(NOTICE[status]);
  }, [load]);

  const unlink = async () => {
    if (!window.confirm("Disconnect Discord? Elco will remove the community roles it gave you on the IELS Circle server.")) return;
    setBusy(true);
    const res = await fetch("/api/discord/link", { method: "DELETE" }).catch(() => null);
    setBusy(false);
    setNotice(res?.ok ? { ok: true, text: "Discord is disconnected." } : { ok: false, text: "Couldn't disconnect. Please try again." });
    load();
  };

  if (state.s !== "ready") return null;
  const { link } = state;
  return (
    <section id="discord" aria-labelledby="discord-title" className={cn(cardGloss, "scroll-mt-24 p-6 md:p-8")} data-testid="settings-discord">
      <div className="mb-4 flex items-start gap-3">
        <span className="mt-0.5 text-[#577E90]" aria-hidden="true"><MessageCircle size={22} /></span>
        <div>
          <h2 id="discord-title" className="text-xl font-bold">IELS Circle Discord</h2>
          <p className="mt-1 text-base text-[#2F4157]/65">Link Discord so Elco AI can give you your community roles (Verified Member, Mentor, Ambassador, Alumni) in the voice server. Paid plans never change Discord roles. If Elco is connected too, you can appear in Elco's weekly practice shout-out (turn it off with /streak hide).</p>
        </div>
      </div>
      {link ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-base"><CheckCircle2 size={16} className="text-[#577E90]" aria-hidden="true" /> Linked as <strong>{link.discord_username ?? "your Discord account"}</strong></p>
          <button type="button" onClick={unlink} disabled={busy} className={btnSecondary}>{busy ? "Disconnecting…" : "Disconnect"}</button>
        </div>
      ) : (
        <a href="/api/discord/oauth/start" className={btnPrimary} data-testid="settings-discord-link">Link Discord</a>
      )}
      {notice && <p role={notice.ok ? "status" : "alert"} className={cn("mt-4 text-base", notice.ok ? "text-[#577E90]" : "text-[#C04C4E]")}>{notice.text}</p>}
    </section>
  );
}
