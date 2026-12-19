"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { Compass, LogOut } from "lucide-react";
import { ACCOUNT_ITEMS, ADMIN_NAV_GROUP, SECTIONS, isItemActive } from "./nav";
import { BottomSheet } from "./BottomSheet";
import { Divider, NavGroup, NavItem, SectionLabel, ring, sectionLeaves, type Leaf } from "./sidebar/NavLinks";
import { Avatar } from "./Avatar";
import { useAccountSummary } from "./useAccountSummary";
import { shortName } from "@/lib/names";
import { track } from "@/lib/analytics";
import { ElcoPromo } from "./sidebar/ElcoPromo";
import { useStoryAdmin } from "./stories-admin/useStoryAdmin";
import { useHeaderCounts } from "./useHeaderCounts";
import { LanguageSelect } from "@/components/i18n/LanguageSelect";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { cn } from "@/lib/utils";

// Phone dock (< md), IA redesign 19 Dec 2026, in Elco's navy glass MobileNav style: Home · Community · Opportunities
// (centre, emphasised: the most frequent reason to come back) · Learn · You (the member's avatar). "You" opens a sheet:
// profile and Elco-Pass first, then People, Events and Programmes as full rows with their pages, then account rows.
// Search and Inbox are in the top bar (DashboardHeader). DashboardLayout reserves bottom padding for the dock.
const GLASS_NAVY = "border border-white/10 bg-[rgba(47,65,87,0.94)] shadow-[0_1px_0_rgba(255,255,255,0.12)_inset,0_12px_30px_rgba(26,37,52,0.25)] backdrop-blur-[16px]";

export function MobileTabBar() {
  const path = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const { isAdmin } = useStoryAdmin();
  const { unread, community } = useHeaderCounts();
  const summary = useAccountSummary();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const byId = (id: string) => SECTIONS.find((s) => s.id === id)!;
  const sheetIds = ["people", "events", "programmes"];
  const youActive = ACCOUNT_ITEMS.some((i) => isItemActive(i, path)) || sheetIds.some((id) => isItemActive(byId(id), path));

  const plain = (active: boolean) => cn("relative flex min-h-[48px] flex-col items-center justify-center gap-[2px] rounded-[16px] text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
    active ? "text-white" : "text-white/65");
  const cell = (id: string, dot = 0) => {
    const s = byId(id);
    const active = isItemActive(s, path);
    return (
      <Link key={id} href={s.path} onClick={() => track("nav_click", { surface: "dock", section: id })} data-testid={`mobile-nav-${id}`} aria-current={active ? "page" : undefined} className={plain(active)}
        aria-label={dot ? `${t(s.key)}, ${dot} new` : undefined}>
        <span className="relative flex h-[30px] items-center"><s.icon className="h-[21px] w-[21px]" strokeWidth={1.8} aria-hidden="true" />
          {dot > 0 && <span className="absolute -right-[5px] -top-[3px] h-[9px] w-[9px] rounded-full border border-[#2F4157] bg-[#F08A8C]" aria-hidden="true" />}</span>
        {t(s.key)}
      </Link>
    );
  };
  const opp = byId("opportunities");
  const oppActive = isItemActive(opp, path);
  const name = shortName(summary?.display_name?.trim() || "You");

  const signOut = async () => {
    close();
    await createClient().auth.signOut();
    router.push("/sign-in");
    router.refresh();
  };
  const leaf = (i: { path: string; key: string; icon: Leaf["icon"]; id: string; match?: string[] }): Leaf =>
    ({ href: i.path, label: t(i.key), icon: i.icon, id: i.id, match: i.match });

  return (
    <>
      <nav aria-label={t("nav.mainNav")} data-testid="mobile-tab-bar"
        className={cn(GLASS_NAVY, "fixed bottom-[calc(env(safe-area-inset-bottom)+8px)] left-[calc(env(safe-area-inset-left)+10px)] right-[calc(env(safe-area-inset-right)+10px)] z-50 mx-auto grid max-w-[512px] grid-cols-[1fr_1fr_1.3fr_1fr_1fr] items-center rounded-[24px] px-[4px] py-[4px] font-heading md:hidden")}>
        {cell("home")}
        {cell("community", community)}
        <Link href={opp.path} onClick={() => track("nav_click", { surface: "dock", section: "opportunities" })} data-testid="mobile-nav-opportunities" aria-current={oppActive ? "page" : undefined} className={cn(plain(oppActive), "font-semibold")}>
          <span className={cn("flex h-[30px] w-[52px] items-center justify-center rounded-full transition-colors", oppActive ? "bg-white text-[#2F4157]" : "bg-white/[0.14] text-white")}>
            <opp.icon className="h-[21px] w-[21px]" strokeWidth={1.9} aria-hidden="true" />
          </span><span className="whitespace-nowrap text-[11px]">{t(opp.key)}</span>
        </Link>
        {cell("learn")}
        <button ref={opener} type="button" onClick={() => { setOpen(true); track("nav_click", { surface: "dock", section: "you" }); }} aria-haspopup="dialog" aria-expanded={open} aria-current={youActive ? "true" : undefined}
          data-testid="mobile-nav-you" className={plain(youActive || open)}>
          <span className="flex h-[30px] items-center"><span className={cn("rounded-full", (youActive || open) && "ring-2 ring-white")}><Avatar name={name} url={summary?.hasProfile ? summary.avatar_url : null} size={24} className="bg-[#577E90] text-[10px] text-white" /></span></span>
          {t("nav.you")}
        </button>
      </nav>
      <BottomSheet open={open} onClose={close} title={name} returnFocusTo={opener} testId="mobile-more-sheet">
        <div className="mt-[4px] space-y-[14px] font-heading">
          <Link href="/dashboard/passport" onClick={close} data-testid="drawer-my-profile" className={cn("flex items-center gap-[12px] rounded-[16px] bg-[#F1F4F8] p-[12px]", ring)}>
            <Avatar name={name} url={summary?.hasProfile ? summary.avatar_url : null} size={48} className="bg-[#304156] text-white" />
            <span><span className="block text-[16px] font-semibold text-[#1A2534]">{name}</span><span className="block text-[13px] text-[#4A5B70]">{t("nav.profilePassport")}</span></span>
          </Link>
          {sheetIds.map((id) => {
            const s = byId(id);
            return <NavGroup key={id} id={id} label={t(s.key)} icon={s.icon} items={sectionLeaves(s, unread)} inside={isItemActive(s, path)} onClick={close} testPrefix="drawer" />;
          })}
          <Divider />
          <div role="group" aria-labelledby="more-account">
            <SectionLabel id="more-account">{t("nav.account")}</SectionLabel>
            <div className="grid gap-[2px]">
              {ACCOUNT_ITEMS.filter((i) => i.id !== "my-profile").map((i) => <NavItem key={i.id} item={leaf(i)} onClick={close} testPrefix="drawer" />)}
              <NavItem item={{ href: "/dashboard?tour=1", label: t("tour.take"), icon: Compass, id: "take-tour", exact: true }} onClick={close} testPrefix="drawer" />
              {isAdmin && ADMIN_NAV_GROUP.items.map((i) => <NavItem key={i.id} item={leaf(i)} onClick={close} testPrefix="drawer" />)}
              <div className="flex min-h-[44px] items-center px-[16px]"><LanguageSelect testId="account-language-select" /></div>
              <button type="button" onClick={signOut} data-testid="account-menu-sign-out"
                className={cn("flex min-h-[44px] items-center gap-[14px] rounded-[16px] px-[16px] py-[8px] text-[15px] text-[#C04C4E] hover:bg-[#FEF4F4]", ring)}>
                <LogOut className="h-[20px] w-[20px]" strokeWidth={1.8} aria-hidden="true" />{t("nav.signOut")}
              </button>
            </div>
          </div>
          <ElcoPromo />
        </div>
      </BottomSheet>
    </>
  );
}
