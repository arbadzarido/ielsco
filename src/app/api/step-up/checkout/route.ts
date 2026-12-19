import { NextResponse } from "next/server";
import { z } from "zod";
import { sessionUser } from "@/lib/membership/server";
import { StepUpError, startStepUpCheckout } from "@/lib/stepup/payments";
import { isSameSiteRequest } from "@/lib/integrations/elco";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
// The browser names the registration only: package, price and early bird are decided in Postgres.
const Body = z.object({ registration_id: z.string().uuid() });

export async function POST(request: Request) {
  if (!isSameSiteRequest(request)) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized", message: "Please sign in first." }, { status: 401, headers: noStore });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request", message: "Missing registration." }, { status: 400, headers: noStore });
  try {
    return NextResponse.json(await startStepUpCheckout(user, parsed.data.registration_id), { headers: noStore });
  } catch (e) {
    if (e instanceof StepUpError) return NextResponse.json({ error: e.code, message: e.message }, { status: e.status, headers: noStore });
    console.error("[stepup] checkout", (e as Error).message);
    return NextResponse.json({ error: "server_error", message: "Something went wrong. Please try again." }, { status: 500, headers: noStore });
  }
}
