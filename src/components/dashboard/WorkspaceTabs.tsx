"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { isChildActive, sectionFor } from "./nav";
import { ring } from "./sidebar/NavLinks";
import { useHeaderCounts } from "./useHeaderCounts";
import { elcoHref } from "@/lib/elco";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { cn } from "@/lib/utils";
import { track } from "@/lib/analytics";

// Contextual navigation (IA redesign 19 Dec 2026): a section's pages as tabs in a slim sticky bar at the top of the page,
// so the sidebar only holds the seven sections. Home and Community (which has its own channel rail) have none.
// On phones the tabs scroll sideways under the top bar.
export function WorkspaceTabs() {
  const path = usePathname();
  const { t } = useI18n();
  const { unread } = useHeaderCounts();
  const section = sectionFor(path);
  if (!section?.children?.length) return null;
  const tabs = section.id === "learn"
    ? [...section.children, { label: "Practise with Elco", href: elcoHref("learn-tabs"), icon: ArrowUpRight, id: "learn-elco", external: true }]
    : section.children;
  const current = tabs.find((c) => !c.external && isChildActive(c, path))?.id;
  return (
    <div data-testid="workspace-tabs" className="sticky top-0 z-20 border-b border-[#E3E7ED] bg-white/95 backdrop-blur max-md:top-[61px]">
      <div className="mx-auto flex max-w-[140rem] items-center gap-[16px] px-[16px] md:px-[24px] lg:px-[32px]">
        <p className="hidden shrink-0 items-center gap-[8px] py-[14px] font-heading text-[15px] font-semibold text-[#1A2534] md:flex">
          <section.icon className="h-[18px] w-[18px] text-[#577E90]" strokeWidth={1.9} aria-hidden="true" />{t(section.key)}
        </p>
        <span className="hidden h-[20px] w-px bg-[#E3E7ED] md:block" aria-hidden="true" />
        <nav aria-label={`${t(section.key)} pages`} className="-mb-px flex min-w-0 flex-1 gap-[4px] overflow-x-auto [scrollbar-width:none]">
          {tabs.map((c) => {
            const active = c.id === current;
            const cls = cn("flex shrink-0 items-center gap-[6px] whitespace-nowrap border-b-2 px-[12px] py-[13px] text-[14px] font-semibold transition-colors", ring,
              active ? "border-[#2F4157] text-[#1A2534]" : "border-transparent text-[#6B7A8F] hover:text-[#2F4157]");
            const inner = <>{c.label}{c.id === "inbox" && unread > 0 && <span className="rounded-full bg-[#FDEEEE] px-[7px] text-[11px] text-[#C04C4E]">{unread}<span className="sr-only"> unread</span></span>}{c.external && <ArrowUpRight size={13} aria-hidden="true" />}</>;
            return c.external
              ? <a key={c.id} href={c.href} target={c.href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className={cls} data-testid={`tab-${c.id}`} onClick={() => track("nav_click", { surface: "tabs", section: c.id })}>{inner}</a>
              : <Link key={c.id} href={c.href} aria-current={active ? "page" : undefined} className={cls} data-testid={`tab-${c.id}`} onClick={() => track("nav_click", { surface: "tabs", section: c.id })}>{inner}</Link>;
          })}
        </nav>
      </div>
    </div>
  );
}
