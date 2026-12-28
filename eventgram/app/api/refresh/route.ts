import { NextResponse } from "next/server";
import { syncOnRequest } from "@/lib/eventhub/sync";

// A sync reads up to ~25 EventHub pages with short pauses.
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** The refresh button in the header. Public, but limited to one EventHub sync every few minutes. */
export async function POST() {
  const r = await syncOnRequest();
  return NextResponse.json(r, { status: r.state === "done" && !r.result.ok ? 502 : 200 });
}
