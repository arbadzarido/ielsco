"use client";

// Inline stage dropdown for tracker lists (Partnerships, Speakers): change a record's stage straight from the row.
// The write goes through the same guarded table as the record sheet, so database rules (for example the partnership
// readiness gate before "Ready" and later stages) still apply; a refused change shows the reason and the row keeps
// its old stage.
import { useState } from "react";
import { useOsMe } from "@/components/os/OsProvider";
import { friendlyError } from "@/components/os/data";
import { cn } from "@/lib/utils";

const TONE_CLS: Record<string, string> = {
  neutral: "border-[#DDE2E8] bg-white text-[#3A4B60]",
  blue: "border-[#C9DDF2] bg-[#EEF5FC] text-[#1F5A96]",
  green: "border-[#CBE6D3] bg-[#EEF8F1] text-[#1E6B3A]",
  amber: "border-[#F0DDB0] bg-[#FDF7E8] text-[#8A5A00]",
  red: "border-[#F2CACA] bg-[#FCEFEF] text-[#A12D2F]",
  violet: "border-[#DCD3F2] bg-[#F4F0FC] text-[#5B3FA0]",
};

export function StageSelect({ table, id, value, options, tone, onChanged, column = "stage", label = "Stage", testId }: {
  table: string; id: string; value: string; column?: string; label?: string; testId?: string;
  options: readonly { value: string; label: string }[];
  tone?: string; onChanged: () => void;
}) {
  const { supabase } = useOsMe();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const change = async (next: string) => {
    if (next === value) return;
    setBusy(true); setErr(null);
    const { error } = await supabase.from(table).update({ [column]: next }).eq("id", id);
    setBusy(false);
    if (error) { setErr(friendlyError(error.message ?? String(error))); return; }
    onChanged();
  };
  return (
    <span className="block">
      <select aria-label={`${label} for ${id}`} data-testid={testId} value={value} disabled={busy} onChange={(e) => void change(e.target.value)}
        className={cn("w-full cursor-pointer rounded-full border px-2 py-1 text-xs font-medium disabled:opacity-60", TONE_CLS[tone ?? "neutral"] ?? TONE_CLS.neutral)}>
        {!options.some((o) => o.value === value) && <option value={value}>{value}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {err && <span role="alert" className="mt-1 block whitespace-normal text-[11px] leading-snug text-[#A12D2F]">{err}</span>}
    </span>
  );
}
