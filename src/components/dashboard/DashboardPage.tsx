"use client";

import { useEffect, type ReactNode } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import DashboardLayout from "./DashboardLayout";
import { ErrorState, LoadingState } from "./PageStates";
import { useMemberProfile } from "./useMemberProfile";
import { BookmarksProvider } from "./bookmarks/BookmarksProvider";
import type { MemberProfile, ProfileStorage } from "@/lib/dashboard/types";
import { applyMotionAttribute } from "@/lib/feedback/preferences";

export interface DashboardCtx {
  user: User;
  profile: MemberProfile;
  storage: ProfileStorage;
  save: (p: MemberProfile) => Promise<ProfileStorage>;
  supabase: SupabaseClient;
}

// Standard wrapper for dashboard pages: auth + profile loading/error states + layout + saved-items context.
export function DashboardPage({ children }: { children: (ctx: DashboardCtx) => ReactNode }) {
  const { state, reload, save, supabase } = useMemberProfile();
  // Calm mode chosen in Settings → Sound & motion applies on every dashboard page of this device.
  useEffect(() => { applyMotionAttribute(); }, []);

  if (state.status === "loading") return <DashboardLayout><div className="iels-frame"><LoadingState /></div></DashboardLayout>;
  if (state.status === "error") return <DashboardLayout><div className="iels-frame"><ErrorState message={state.message} onRetry={reload} /></div></DashboardLayout>;

  return (
    <DashboardLayout userName={state.profile.display_name || "Learner"} userAvatar={state.profile.avatar_url}>
      <BookmarksProvider supabase={supabase} userId={state.user.id}>
        {/* The page replaces its loading skeleton with a quick fade (no movement: the skeleton already had the shape). */}
        <div className="motion-swap iels-frame">{children({ user: state.user, profile: state.profile, storage: state.storage, save, supabase })}</div>
      </BookmarksProvider>
    </DashboardLayout>
  );
}
