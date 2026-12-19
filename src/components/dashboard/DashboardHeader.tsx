"use client";

import Image from "next/image";
import Link from "next/link";
import { MessageCircle, Search } from "lucide-react";
import { useHeaderCounts } from "./useHeaderCounts";
import { ring } from "./sidebar/NavLinks";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { cn } from "@/lib/utils";

// Phone header (< md): logo, then Search and Inbox (Instagram pattern: messages stay one tap away without taking a dock
// tab). The member's avatar lives in the dock ("You"), which opens their profile and the rest of IELSco.
export default function DashboardHeader({ userName = "Learner", userAvatar }: { userName?: string; userAvatar?: string | null }) {
  const { t } = useI18n();
  const { unread } = useHeaderCounts();
  void userName; void userAvatar;
  return (
    <div data-testid="mobile-top-bar"
      className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E3E7ED] bg-white/90 px-[16px] pb-[12px] pt-[calc(env(safe-area-inset-top)+12px)] font-heading backdrop-blur-md md:hidden">
      <Link href="/dashboard" data-testid="header-logo-link" className={cn("flex shrink-0 items-center gap-[10px] rounded-[12px]", ring)}>
        <Image src="/images/logos/iels_blue1.png" alt="" width={36} height={36} className="h-[36px] w-[36px] shrink-0 object-contain" />
        <span className="text-[24px] font-semibold leading-none tracking-[-0.02em] text-[#2F4157] max-[379px]:hidden">IELSco</span>
        <span className="sr-only">dashboard home</span>
      </Link>
      <div className="flex items-center gap-[4px]">
        <Link href="/dashboard/search" aria-label={t("nav.search")} data-testid="mobile-search-link" className={cn("flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#2F4157] hover:bg-[#2F4157]/[0.06]", ring)}>
          <Search className="h-[22px] w-[22px]" strokeWidth={1.8} aria-hidden="true" />
        </Link>
        <Link href="/dashboard/connect/messages" aria-label={unread ? `${t("nav.inbox")}, ${unread} ${t("nav.unread")}` : t("nav.inbox")} data-testid="mobile-inbox-link"
          className={cn("relative flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#2F4157] hover:bg-[#2F4157]/[0.06]", ring)}>
          <MessageCircle className="h-[22px] w-[22px]" strokeWidth={1.8} aria-hidden="true" />
          {unread > 0 && <span className="absolute right-[6px] top-[6px] min-w-[18px] rounded-full bg-[#C04C4E] px-[5px] text-center text-[11px] font-semibold leading-[18px] text-white" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
        </Link>
      </div>
    </div>
  );
}
