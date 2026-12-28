import { NextResponse } from "next/server";
import { isPushService, pushKeys, sendPush } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notReady = () => NextResponse.json({ error: "not_ready" }, { status: 503 });

/** The public key a browser needs before it can turn reminders on. */
export async function GET() {
  try {
    return NextResponse.json({ key: (await pushKeys(createAdminClient())).public_key });
  } catch {
    return notReady();
  }
}

/** Turns reminders on for this phone, or updates which events it has saved. */
export async function POST(request: Request) {
  const b = await request.json().catch(() => null);
  const s = b?.subscription;
  const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
  if (!text(s?.endpoint, 1000) || !text(s?.keys?.p256dh, 200) || !text(s?.keys?.auth, 100) || !isPushService(s.endpoint) || !Array.isArray(b.eventIds))
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const device = { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth };
  const event_ids = b.eventIds.filter((x: unknown) => typeof x === "string" && UUID.test(x)).slice(0, 200);
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("push_devices").upsert({ ...device, event_ids, updated_at: new Date().toISOString() }, { onConflict: "endpoint" });
    if (error) return notReady();
    if (b.hello) await sendPush(await pushKeys(admin), device, { title: "Reminders are on", body: "You'll get a nudge an hour before events you save.", url: "/saved", tag: "hello" });
    return NextResponse.json({ ok: true });
  } catch {
    return notReady();
  }
}

/** Turns reminders off for this phone. */
export async function DELETE(request: Request) {
  const b = await request.json().catch(() => null);
  if (typeof b?.endpoint !== "string") return NextResponse.json({ error: "bad_request" }, { status: 400 });
  await createAdminClient().from("push_devices").delete().eq("endpoint", b.endpoint);
  return NextResponse.json({ ok: true });
}
