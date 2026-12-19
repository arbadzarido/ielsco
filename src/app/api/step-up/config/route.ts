import { NextResponse } from "next/server";
import { stepUpConfig } from "@/lib/stepup/payments";

export const dynamic = "force-dynamic";

// Whether Step Up checkout is open (gateway configured AND the Company OS switch on) and the public Snap client key.
export async function GET() {
  return NextResponse.json(await stepUpConfig(), { headers: { "Cache-Control": "no-store" } });
}
