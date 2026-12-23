"use client";

// GIF 2026 delegates inside Company OS. GIF admins (public.gif_admins) get the full assessment dashboard; founders and
// the Growth and Operations managers get the campaign tracker. The database decides which (gif_is_admin, gif_can_monitor).
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { useOsMe } from "@/components/os/OsProvider";
import { Empty, Loading, PageTitle } from "@/components/os/ui";
import { CampaignTracker } from "@/components/gif/admin/CampaignTracker";
import { GifAdmin } from "@/components/gif/admin/GifAdmin";

export default function GifDelegatesPage() {
  const { supabase } = useOsMe();
  const [state, setState] = useState<{ user: User | null; admin: boolean; monitor: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([supabase.auth.getUser(), supabase.rpc("gif_is_admin"), supabase.rpc("gif_can_monitor")])
      .then(([u, a, m]) => { if (alive) setState({ user: u.data.user, admin: a.data === true, monitor: m.data === true }); });
    return () => { alive = false; };
  }, [supabase]);
  if (!state) return <Loading />;
  return (
    <div>
      <PageTitle title="GIF 2026 delegates" crumbs={[{ href: "/os/gif", label: "GIF Summer 2027" }]}
        description={state.admin ? "Run the delegate campaign, assess their work and record reimbursements." : "Follow the delegate campaign. Arba assesses the work; letters, feedback and messages stay private."} />
      {state.admin && state.user ? <GifAdmin supabase={supabase} user={state.user} embedded />
        : state.monitor ? <CampaignTracker supabase={supabase} />
        : <Empty title="This page isn't available to you" body="It is for founders and the Growth and Operations managers. Ask a founder if you need access." />}
    </div>
  );
}
