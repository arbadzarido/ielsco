"use client";

import Image from "next/image";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { AccountMenu } from "./AccountMenu";
import { Avatar } from "./Avatar";
import { NavLinks, ring } from "./sidebar/NavLinks";
import { ElcoPromo } from "./sidebar/ElcoPromo";
import { useAccountSummary } from "./useAccountSummary";
import { useSidebar } from "./useSidebar";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { shortName } from "@/lib/names";
import { cn } from "@/lib/utils";

// Desktop/tablet sidebar (md and up), IA redesign 19 Dec 2026. Docked full height with a hairline border (the app is one
// surface, not a floating card), keeping Elco's AppShell item styles, Elco card and profile card. Seven flat sections;
// collapsible to an icon rail (useSidebar). Phones use DashboardHeader + MobileTabBar.
export function DashboardSidebar({ userName, userAvatar }: { userName: string; userAvatar?: string | null }) {
  const { t } = useI18n();
  const { collapsed, toggle } = useSidebar();
  const summary = useAccountSummary();
  const name = shortName(summary?.display_name?.trim() || userName);
  const avatar = summary?.hasProfile ? summary.avatar_url : userAvatar;
  return (
    <aside data-testid="dashboard-sidebar" data-collapsed={collapsed ? "true" : "false"}
      style={{ width: "var(--sidebar-w, 264px)" }}
      className="fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-[#E3E7ED] bg-white pb-[12px] pt-[16px] font-heading transition-[width] duration-200 motion-reduce:transition-none md:flex">
      <div className={cn("mb-[12px] flex items-center", collapsed ? "flex-col gap-[10px] px-[12px]" : "justify-between pl-[18px] pr-[10px]")}>
        <Link href="/dashboard" data-testid="sidebar-logo" className={cn("inline-flex shrink-0 items-center gap-[10px] rounded-[12px]", ring)}>
          <Image src="/images/logos/iels_blue1.png" alt="" width={34} height={34} className="h-[34px] w-[34px] shrink-0 object-contain" />
          {!collapsed && <span className="text-[22px] font-semibold leading-none tracking-[-0.02em] text-[#2F4157]">IELSco</span>}
          <span className="sr-only">dashboard home</span>
        </Link>
        <button type="button" onClick={toggle} data-testid="sidebar-toggle" aria-label={t(collapsed ? "nav.expandSidebar" : "nav.collapseSidebar")} title={t(collapsed ? "nav.expandSidebar" : "nav.collapseSidebar")}
          className={cn("flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-[#6B7A8F] hover:bg-[#2F4157]/[0.06] hover:text-[#2F4157]", ring)}>
          {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
        </button>
      </div>
      <nav aria-label={t("nav.mainNav")} className={cn("flex min-h-0 flex-1 flex-col gap-[4px] overflow-y-auto overflow-x-hidden [&>*]:shrink-0", collapsed ? "px-[12px]" : "px-[12px]")}>
        <NavLinks collapsed={collapsed} />
      </nav>
      <div className={cn("mt-[8px] space-y-[10px] border-t border-[#E3E7ED] pt-[10px]", collapsed ? "px-[12px]" : "px-[12px]")}>
        {!collapsed && <ElcoPromo />}
        {collapsed ? (
          <Link href="/dashboard/passport" aria-label={t("nav.profilePassport")} title={name} className={cn("mx-auto flex h-[44px] w-[44px] items-center justify-center rounded-full", ring)}>
            <Avatar name={name} url={avatar} size={36} className="bg-[#304156] text-white" />
          </Link>
        ) : <AccountMenu userName={userName} userAvatar={userAvatar} placement="up" />}
      </div>
    </aside>
  );
}
