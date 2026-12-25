"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { PROGRAMS, type Program } from "@/data/dashboard/programs";
import { useNavAccess } from "../useNavAccess";
import { cardGloss, focusRing } from "../ui";
import { cn } from "@/lib/utils";

// The five IELSco projects on Home: two wide cards, then three. GIF delegates reach their portal from the GIF card
// (/dashboard/gif shows the right workspace), so its link text changes for them.
export function ProgramCover({ program, sizes, className }: { program: Program; sizes: string; className?: string }) {
  const art = program.imageFit === "contain";
  return (
    <span className={cn("relative block overflow-hidden", art ? "bg-[#DCEAF1]" : "bg-[#EAEFF5]", className)}>
      <Image src={program.image} alt="" fill sizes={sizes} style={{ objectPosition: program.imagePosition }} className={art ? "object-contain px-6 pt-6" : "object-cover"} />
    </span>
  );
}

export function ProgramGrid() {
  const { gifDelegate } = useNavAccess();
  return (
    <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-6">
      {PROGRAMS.map((p, i) => {
        const action = p.actions[0];
        const label = p.id === "gif" && gifDelegate ? "Open your GIF dashboard" : action.label;
        const Icon = action.external ? ArrowUpRight : ArrowRight;
        const last = i === PROGRAMS.length - 1;
        return (
          <li key={p.id} className={cn(i < 2 ? "xl:col-span-3" : "xl:col-span-2", last && "md:col-span-2")}>
            <Link href={action.href} {...(action.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} data-testid={`home-program-${p.id}`}
              className={cn(cardGloss, "motion-lift group flex h-full flex-col overflow-hidden rounded-3xl hover:border-[#577E90]", focusRing)}>
              <ProgramCover program={p} sizes={i < 2 ? "(min-width: 768px) 50vw, 100vw" : "(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw"}
                className={cn("aspect-[16/9]", last && "md:aspect-[16/5] xl:aspect-[16/9]")} />
              <span className="flex flex-1 flex-col gap-1 p-5">
                <span className="text-[14px] font-semibold text-[#577E90]">{p.status}</span>
                <span className="text-[18px] font-bold leading-snug text-[#1A2534]">{p.name}</span>
                <span className="text-[15px] leading-relaxed text-[#2F4157]/75">{p.summary}</span>
                <span className="mt-auto inline-flex items-center gap-1.5 pt-3 text-[15px] font-semibold text-[#2F4157] underline-offset-4 group-hover:underline">{label} <Icon size={16} aria-hidden="true" /></span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
