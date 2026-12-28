import { NextResponse } from "next/server";
import { sendReminders } from "@/lib/send-reminders";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** Supabase calls this every 5 minutes. Safe for anyone to call: each reminder is only ever sent once. */
export async function POST() {
  try {
    return NextResponse.json(await sendReminders(createAdminClient()));
  } catch {
    return NextResponse.json({ error: "not_ready" }, { status: 503 });
  }
}
