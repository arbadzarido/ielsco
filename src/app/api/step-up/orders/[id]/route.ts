import { NextResponse } from "next/server";
import { sessionUser } from "@/lib/membership/server";
import { StepUpError, getMyStepUpOrder } from "@/lib/stepup/payments";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

// The signed-in participant's order; ?refresh=1 re-checks an open order with Midtrans.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await sessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const { id } = await params;
  try {
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    return NextResponse.json({ order: await getMyStepUpOrder(user, id, refresh) }, { headers: noStore });
  } catch (e) {
    if (e instanceof StepUpError) return NextResponse.json({ error: e.code, message: e.message }, { status: e.status, headers: noStore });
    return NextResponse.json({ error: "server_error" }, { status: 500, headers: noStore });
  }
}
