"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loading } from "@/components/os/ui";

// People now lives in Departments (Departments → People), so there is one place for the organisation and its people.
// Old links keep working: /os/people?view=…&person=… opens the same view there. Profiles stay at /os/people/[id].
function Redirect() {
  const router = useRouter();
  const params = useSearchParams();
  useEffect(() => {
    const q = new URLSearchParams(params.toString());
    q.set("tab", "people");
    router.replace(`/os/departments?${q.toString()}`);
  }, [params, router]);
  return <Loading />;
}

export default function PeoplePage() {
  return <Suspense fallback={<Loading />}><Redirect /></Suspense>;
}
