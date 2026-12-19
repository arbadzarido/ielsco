"use client";

import { ReactNode, useRef } from "react";
import { usePathname } from "next/navigation";
import { useEnterOnChange } from "@/lib/motion";
import DashboardHeader from "./DashboardHeader";
import { DashboardSidebar } from "./DashboardSidebar";
import { MobileTabBar } from "./MobileTabBar";
import dynamic from "next/dynamic";
import { useI18n } from "@/lib/i18n/I18nProvider";

// Elco Help is a floating button that opens a panel on demand; its code loads after the page is interactive.
const ElcoCopilot = dynamic(() => import("@/components/elco/ElcoCopilot").then((m) => m.ElcoCopilot), { ssr: false });


interface DashboardLayoutProps {
  children: ReactNode;
  // Kept so legacy dashboard pages still compile. Tiers are no longer shown in the core dashboard.
  userTier?: "explorer" | "insider" | "visionary";
  userName?: string;
  userAvatar?: string | null;
}

export default function DashboardLayout({ children, userName = "Learner", userAvatar }: DashboardLayoutProps) {
  const { t } = useI18n();
  // Page content rises in on every route change; the sidebar and header stay still (shared motion contract).
  const main = useRef<HTMLDivElement>(null);
  useEnterOnChange(main, usePathname());
  return (
    <div className="min-h-screen bg-white font-sans text-[#2F4157]">
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-[#2F4157]"
      >
        {t("common.skipToContent")}
      </a>
      <DashboardSidebar userName={userName} userAvatar={userAvatar} />
      <div className="flex min-h-screen flex-col md:pl-[352px]">
        <DashboardHeader userName={userName} userAvatar={userAvatar} />
        <div id="dashboard-main" ref={main} className="relative z-0 w-full flex-1 pb-[calc(env(safe-area-inset-bottom)+96px)] md:pb-[64px]">
          <div className="iels-frame">{children}</div>
        </div>
        <footer className="hidden border-t border-[#E3E7ED]/60 py-6 text-center text-sm text-[#2F4157]/50 md:block">
          © {new Date().getFullYear()} IELS. All rights reserved.
        </footer>
      </div>
      <MobileTabBar />
      <ElcoCopilot />
    </div>
  );
}
