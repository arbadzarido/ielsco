"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/analytics";

// Desktop sidebar width (IA redesign 19 Dec 2026): expanded (264px) or an icon rail (76px). The member's choice is kept
// on this device. With no choice made, Community starts as a rail below 1536px so its channel rail has room.
// The width is published as --sidebar-w on <html>, which DashboardLayout uses to offset the content.
const KEY = "iels.sidebar";
const EVENT = "iels:sidebar";
export const SIDEBAR_EXPANDED = 264;
export const SIDEBAR_COLLAPSED = 76;

type Pref = "expanded" | "collapsed" | null;
const read = (): Pref => { try { const v = window.localStorage.getItem(KEY); return v === "expanded" || v === "collapsed" ? v : null; } catch { return null; } };
const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb); window.addEventListener("storage", cb); window.addEventListener("resize", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); window.removeEventListener("resize", cb); };
};

export function useSidebar() {
  const path = usePathname() ?? "";
  const pref = useSyncExternalStore(subscribe, read, () => null);
  const wide = useSyncExternalStore(subscribe, () => window.innerWidth >= 1536, () => true);
  const workspace = path.startsWith("/dashboard/community") || path.startsWith("/dashboard/circles");
  const collapsed = pref ? pref === "collapsed" : workspace && !wide;
  useEffect(() => {
    document.documentElement.style.setProperty("--sidebar-w", `${collapsed ? SIDEBAR_COLLAPSED : SIDEBAR_EXPANDED}px`);
  }, [collapsed]);
  const toggle = useCallback(() => {
    try { window.localStorage.setItem(KEY, collapsed ? "expanded" : "collapsed"); } catch { /* storage unavailable */ }
    window.dispatchEvent(new Event(EVENT));
    track("sidebar_toggled", { to: collapsed ? "expanded" : "collapsed" });
  }, [collapsed]);
  return { collapsed, toggle };
}
