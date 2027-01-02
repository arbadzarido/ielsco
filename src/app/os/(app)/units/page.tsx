"use client";

import Link from "next/link";
import { useQuery } from "@/components/os/data";
import { ENTITY_LABEL, useUnits } from "@/components/os/units";
import { Badge, Empty, ErrorLine, Loading, PageTitle, muted, panel, ring } from "@/components/os/ui";
import { cn } from "@/lib/utils";

export default function UnitsPage() {
  const units = useUnits();
  const tasks = useQuery<{ business_unit: string | null; status: string; due_date: string | null }[]>(
    (s) => s.from("os_tasks").select("business_unit, status, due_date").not("business_unit", "is", null).not("status", "in", '("Done","Cancelled")').limit(5000), []);
  if (units.loading && !units.data) return <Loading />;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  return (
    <div>
      <PageTitle title="Business units" description="IELSco Group. Each unit has its own workspace; you see the units you belong to." />
      <ErrorLine message={units.error ?? tasks.error} />
      {!units.data?.length && !units.error && <Empty title="No business unit yet" body="A founder adds you to a unit." />}
      <div className="grid gap-4 md:grid-cols-2" data-testid="os-units">
        {(units.data ?? []).map((u) => {
          const mine = (tasks.data ?? []).filter((t) => t.business_unit === u.key);
          const late = mine.filter((t) => t.due_date && t.due_date < today).length;
          return (
            <Link key={u.key} href={`/os/units/${u.key}`} className={cn(panel, "block p-4 hover:border-[#C9D1DB]", ring)} data-testid={`os-unit-${u.key}`}>
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-semibold text-[#1F2D3D]">{u.name}</h2>
                <Badge tone={u.entity_status === "planned" ? "amber" : "neutral"}>{ENTITY_LABEL[u.entity_status]}</Badge>
              </div>
              <p className={cn("mt-1 text-sm", muted)}>{u.promise}</p>
              <p className="mt-2 text-xs text-[#3A4B60]">{u.legal_name}</p>
              <p className="mt-3 text-sm text-[#1F2D3D]">{mine.length} open tasks{late ? `, ${late} overdue` : ""}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
