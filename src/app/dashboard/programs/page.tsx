"use client";

import Link from "next/link";
import { DashboardPage } from "@/components/dashboard/DashboardPage";
import { PageHeader } from "@/components/dashboard/PageStates";
import { btnLink } from "@/components/dashboard/ui";
import { ProgramCard } from "@/components/dashboard/programs/ProgramCard";
import { PROGRAMS } from "@/data/dashboard/programs";
import { useI18n } from "@/lib/i18n/I18nProvider";

export default function ProgramsPage() {
  const { t } = useI18n();
  return (
    <DashboardPage>
      {() => (
        <div className="iels-page iels-page--wide space-y-8">
          <PageHeader title={t("pages.programsTitle")} description={t("pages.programsBody")}>
            <Link href="/dashboard/search" className={btnLink}>Search everything</Link>
          </PageHeader>
          <div data-testid="programs-list">{PROGRAMS.map((p) => <ProgramCard key={p.id} program={p} />)}</div>
        </div>
      )}
    </DashboardPage>
  );
}
