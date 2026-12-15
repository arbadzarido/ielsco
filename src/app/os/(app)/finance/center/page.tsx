"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Expenses, Overview, Transactions } from "@/components/os/fpa/money";
import { Budgets, Investments, Pay, Plan, Reports } from "@/components/os/fpa/plan";
import { Revenue } from "@/components/os/fpa/revenue";
import { useFpa } from "@/components/os/fpa/shared";
import { useOsMe } from "@/components/os/OsProvider";
import { Empty, ErrorLine, Loading, PageTitle, Tabs, linkCls } from "@/components/os/ui";

const TABS = [["overview", "Overview"], ["transactions", "Transactions"], ["expenses", "Expenses"], ["revenue", "Revenue"], ["budgets", "Budgets"], ["plan", "Plan"], ["pay", "Pay"], ["investments", "Investments"], ["reports", "Reports"]] as const;

// The Financial Command Center: one plan for both companies. What each person sees is decided by RLS.
function Center() {
  const search = useSearchParams(), pathname = usePathname();
  const tab = TABS.find(([k]) => k === search.get("tab"))?.[0] ?? "overview", state = search.get("state");
  const { ctx, error, ready, allowed } = useFpa();
  const { me } = useOsMe();
  const href = (k: string) => `${pathname}?tab=${k}`;
  if (!ready) return <Loading />;
  if (!allowed && me.needsMfa) return <Empty title="Turn on two-step verification" body={<>Finance opens for founders once it is on. <Link href="/os/account" className={linkCls}>Set it up in My account</Link></>} />;
  if (!allowed) return <Empty title="Finance only" body="This page is for founders and Finance. Your own requests are under Expenses and income." />;
  return (
    <div data-testid="os-fpa">
      <PageTitle title="Financial Command Center" description="What we have, what we owe, what we need to sell, and when it pays for itself." />
      <Tabs label="Finance sections" current={tab} hrefFor={href} tabs={TABS.filter(([k]) => k !== "pay" || ctx?.founder).map(([key, label]) => ({ key, label }))} />
      <ErrorLine message={error} />
      {ctx && tab === "overview" && <Overview ctx={ctx} href={href} />}
      {ctx && tab === "transactions" && <Transactions key={state} ctx={ctx} initialState={state} />}
      {ctx && tab === "expenses" && <Expenses ctx={ctx} />}
      {ctx && tab === "revenue" && <Revenue ctx={ctx} />}
      {ctx && tab === "budgets" && <Budgets ctx={ctx} />}
      {ctx && tab === "plan" && <Plan ctx={ctx} />}
      {ctx && tab === "pay" && <Pay ctx={ctx} />}
      {ctx && tab === "investments" && <Investments ctx={ctx} />}
      {ctx && tab === "reports" && <Reports ctx={ctx} />}
    </div>
  );
}
export default function FinanceCenterPage() { return <Suspense fallback={<Loading />}><Center /></Suspense>; }
