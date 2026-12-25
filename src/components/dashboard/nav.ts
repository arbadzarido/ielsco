import type { LucideIcon } from "lucide-react";
import { CircleCIcon } from "@/components/brand/CircleCIcon";
import { GifIcon } from "@/components/brand/GifIcon";
import {
  BadgeCheck, BookOpenText, Bookmark, CalendarDays, ClipboardList, Compass, GraduationCap, HandHeart, HelpCircle, Home, IdCard,
  Globe2, Library, ListChecks, MessageCircle, MessagesSquare, Newspaper, Target, BriefcaseBusiness, Settings, Users, UsersRound, Rocket } from "lucide-react";

// Dashboard navigation (IA redesign 19 Dec 2026, docs/product/IA-REDESIGN-2026-12.md). One home per job:
//   Home · Learn · Opportunities · Community · People · Events · Programmes
// The sidebar shows only these seven flat items (collapsible to an icon rail). Each section's pages are contextual tabs
// drawn at the top of the page (WorkspaceTabs), not sidebar rows. Community has its own channel rail instead of tabs.
// Phones: Home · Community · Opportunities (centre) · Learn · You; People, Events and Programmes are in the You sheet.
// Pages without a tab keep their routes and are listed in `match` so the right section stays highlighted.
export type NavItem = { key: string; path: string; icon: LucideIcon; id: string; match?: string[] };
export type NavGroup = { id: string; title: string | null; items: NavItem[] };
// A tab: `match` = other URL prefixes that count as this tab; `exact` = only this URL; `external` opens a new tab.
export type NavChild = { label: string; href: string; icon: LucideIcon; id: string; match?: string[]; exact?: boolean; external?: boolean };
export type Section = NavItem & { children?: NavChild[]; blurb?: string };

const PEOPLE_PAGES = ["/dashboard/connect/discover", "/dashboard/connect/people", "/dashboard/people", "/dashboard/social", "/dashboard/sea-exchange",
  "/dashboard/connect/quick-match", "/dashboard/connect/safety", "/dashboard/connect/elco"];

export const SECTIONS: Section[] = [
  { key: "nav.home", path: "/dashboard", icon: Home, id: "home" },
  {
    key: "nav.learn", path: "/dashboard/courses", icon: GraduationCap, id: "learn", blurb: "Courses, materials and practice",
    match: ["/dashboard/courses", "/dashboard/tutoring", "/dashboard/programs", "/dashboard/my-learning", "/dashboard/learning", "/dashboard/explore",
      "/dashboard/pulse", "/dashboard/discover/stories", "/dashboard/goals", "/dashboard/my-goals"],
    children: [
      { label: "My learning", href: "/dashboard/courses", icon: BookOpenText, id: "my-learning", match: ["/dashboard/tutoring", "/dashboard/my-learning", "/dashboard/learning"] },
      { label: "Programs", href: "/dashboard/programs", icon: Library, id: "courses" },
      { label: "Materials", href: "/dashboard/explore", icon: Newspaper, id: "materials", match: ["/dashboard/pulse"] },
      { label: "Stories", href: "/dashboard/discover/stories", icon: Newspaper, id: "stories" },
    ],
  },
  {
    key: "nav.opportunities", path: "/dashboard/discover/opportunities", icon: BriefcaseBusiness, id: "opportunities", blurb: "Scholarships, internships, fellowships",
    match: ["/dashboard/discover", "/dashboard/opportunities", "/dashboard/search"],
    children: [
      { label: "Browse", href: "/dashboard/discover/opportunities", icon: Compass, id: "opp-browse", match: ["/dashboard/discover"] },
      { label: "My tracker", href: "/dashboard/opportunities", icon: Target, id: "opp-tracker" },
      { label: "Jobs abroad", href: "/opportunities/professional", icon: Globe2, id: "opp-jobs", external: true },
    ],
  },
  // Community draws its own rail (spaces and #channels), so it has no tabs.
  { key: "nav.community", path: "/dashboard/community", icon: MessagesSquare, id: "community", match: ["/dashboard/community", "/dashboard/circles"], blurb: "Spaces, channels and discussions" },
  {
    key: "nav.people", path: "/dashboard/connect/discover", icon: UsersRound, id: "people", blurb: "Meet members and message connections",
    match: [...PEOPLE_PAGES, "/dashboard/connect/connections", "/dashboard/connect/requests", "/dashboard/connect/messages", "/dashboard/connect/passport", "/dashboard/passport"],
    children: [
      { label: "Discover", href: "/dashboard/connect/discover", icon: Users, id: "people-discover", match: PEOPLE_PAGES },
      { label: "Connections", href: "/dashboard/connect/connections", icon: UsersRound, id: "people-connections" },
      { label: "Requests", href: "/dashboard/connect/requests", icon: HandHeart, id: "people-requests" },
      { label: "Inbox", href: "/dashboard/connect/messages", icon: MessageCircle, id: "inbox" },
      { label: "My Elco-Pass", href: "/dashboard/connect/passport", icon: IdCard, id: "people-passport", match: ["/dashboard/passport"] },
    ],
  },
  {
    key: "nav.events", path: "/dashboard/circle", icon: CalendarDays, id: "events", blurb: "Speaking club and live sessions",
    match: ["/dashboard/events", "/dashboard/circle", "/dashboard/connect/rooms"],
    children: [
      { label: "IELS Circle", href: "/dashboard/circle", icon: CircleCIcon, id: "circle" },
      // IELSco Talks are part of IELSco Events (a section on that page), not a tab of their own.
      { label: "IELSco Events", href: "/dashboard/events/ielsco", icon: CalendarDays, id: "ielsco-events", match: ["/dashboard/events"] },
      { label: "Member rooms", href: "/dashboard/connect/rooms", icon: HandHeart, id: "other-events" },
    ],
  },
  {
    key: "nav.programmes", path: "/dashboard/gif", icon: Rocket, id: "programmes", blurb: "GIF and Step Up",
    match: ["/dashboard/gif", "/dashboard/step-up"],
    children: [
      { label: "Global Impact Fellowship", href: "/dashboard/gif", icon: GifIcon, id: "gif" },
      { label: "Step Up", href: "/dashboard/step-up", icon: Rocket, id: "step-up" },
    ],
  },
];

// Profile card menu (sidebar bottom) and the Account part of the phone More sheet.
export const ACCOUNT_ITEMS: NavItem[] = [
  { key: "nav.profilePassport", path: "/dashboard/passport", icon: IdCard, id: "my-profile", match: ["/dashboard/profile"] },
  { key: "nav.saved", path: "/dashboard/shelf", icon: Bookmark, id: "shelf" },
  { key: "nav.membership", path: "/dashboard/membership", icon: BadgeCheck, id: "membership", match: ["/dashboard/membership", "/dashboard/settings/membership"] },
  { key: "nav.settings", path: "/dashboard/settings", icon: Settings, id: "settings" },
  { key: "nav.help", path: "/dashboard/help", icon: HelpCircle, id: "help" },
];

// Kept for older imports.
export const NAV_GROUPS: NavGroup[] = [{ id: "main", title: null, items: SECTIONS }];
export const NAV_ITEMS: NavItem[] = [...SECTIONS, ...ACCOUNT_ITEMS];

// Shown only to staff admins (public.staff_roles, checked with useStoryAdmin). Access is enforced by RLS / RPCs.
export const ADMIN_NAV_GROUP: NavGroup = {
  id: "admin",
  title: "nav.adminGroup",
  items: [
    { key: "nav.memberStories", path: "/dashboard/admin/stories", icon: BookOpenText, id: "admin-stories" },
    { key: "nav.adminOperations", path: "/dashboard/admin/operations", icon: ClipboardList, id: "admin-operations" },
    { key: "nav.adminOpportunities", path: "/dashboard/admin/opportunities", icon: ListChecks, id: "admin-opportunities" },
  ],
};

// Hidden features that can be put back later without code changes elsewhere: Quick Match returns as a Social page
// with NEXT_PUBLIC_QUICK_MATCH_IN_NAV=true (it still needs connect_settings.quick_match_enabled and a TURN relay).
export const QUICK_MATCH_IN_NAV = process.env.NEXT_PUBLIC_QUICK_MATCH_IN_NAV === "true";
if (QUICK_MATCH_IN_NAV) {
  SECTIONS.find((s) => s.id === "people")?.children?.push({ label: "Quick Match (beta)", href: "/dashboard/connect/quick-match", icon: UsersRound, id: "quick-match" });
}

const under = (prefix: string, pathname: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export function isNavActive(path: string, pathname: string | null) {
  if (!pathname) return false;
  return path === "/dashboard" ? pathname === "/dashboard" : under(path, pathname);
}

// Active state for a menu item that owns several URL prefixes.
export function isItemActive(item: NavItem, pathname: string | null) {
  if (!pathname) return false;
  if (item.path === "/dashboard") return pathname === "/dashboard";
  if (item.match?.some((m) => under(m, pathname))) return true;
  if (item.id === "people") return pathname === "/dashboard/connect";
  return under(item.path, pathname);
}

export function isChildActive(c: NavChild, pathname: string | null) {
  if (!pathname) return false;
  if (c.exact) return pathname === c.href;
  return [c.href, ...(c.match ?? [])].some((m) => under(m, pathname));
}

export const sectionFor = (pathname: string | null) => SECTIONS.find((s) => s.id !== "home" && isItemActive(s, pathname)) ?? null;
export const sectionById = (id: string) => SECTIONS.find((s) => s.id === id)!;
