"use client";

import { useEffect, useState } from "react";
import { useMyRecords } from "./useMyRecords";
import { badgeCount, buildNotifications, type NotificationCategory } from "@/lib/me/notifications";
import { setSoundEnabled, soundEnabled } from "@/lib/feedback/preferences";
import { play } from "@/lib/feedback/sound";

// Several components use this hook; these module-level values make the side effects below happen once per page.
let soundSynced = false;
let lastCommunity: number | null = null;

// Which notification categories this member muted. A per-device display preference (nothing is sent anywhere), so
// localStorage is enough; every category is on by default.
const MUTED_KEY = "iels:notifications:muted";
export const MUTED_EVENT = "iels:notifications-muted";

export function readMuted(): Set<NotificationCategory> {
  try {
    const raw = window.localStorage.getItem(MUTED_KEY);
    return new Set(raw ? (JSON.parse(raw) as NotificationCategory[]) : []);
  } catch {
    return new Set();
  }
}

export function writeMuted(muted: Set<NotificationCategory>) {
  try {
    window.localStorage.setItem(MUTED_KEY, JSON.stringify([...muted]));
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
  window.dispatchEvent(new Event(MUTED_EVENT));
}

// Badge numbers for the top bar: unread messages (inbox) and notifications that need the member to act.
// Refreshed every two minutes while the tab is visible.
export function useHeaderCounts() {
  const { state, reload } = useMyRecords();
  const [muted, setMuted] = useState<Set<NotificationCategory>>(new Set());

  useEffect(() => {
    const sync = () => setMuted(readMuted());
    sync();
    window.addEventListener(MUTED_EVENT, sync);
    return () => window.removeEventListener(MUTED_EVENT, sync);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void reload(); }, 120_000);
    return () => window.clearInterval(id);
  }, [reload]);

  const ready = state.s === "ready" ? state.data : null;
  useEffect(() => {
    const c = ready?.community;
    if (!c) return;
    // The sound choice saved to the account wins over this device's default, once per page load.
    if (!soundSynced && c.sound) { soundSynced = true; if ((c.sound === "on") !== soundEnabled()) setSoundEnabled(c.sound === "on"); }
    // A quiet cue when new mentions/replies arrive (the badge count is the visual sign).
    if (lastCommunity !== null && c.notifications > lastCommunity) play("mention");
    lastCommunity = c.notifications;
  }, [ready]);

  if (state.s !== "ready") return { unread: 0, notifications: 0, community: 0 };
  const c = state.data.community;
  return { unread: state.data.unread, notifications: badgeCount(buildNotifications(state.data), muted), community: (c?.notifications ?? 0) + (c?.unread ?? 0) };
}
