import "server-only";
import { addDays, todayIST } from "@/lib/format";
import { pushKeys, sendPush, type Device } from "@/lib/push";
import { dueReminders } from "@/lib/reminders";
import type { createAdminClient } from "@/lib/supabase/admin";

/** Sends every reminder that's due. Each one is recorded first, so running this twice never sends it twice. */
export async function sendReminders(admin: ReturnType<typeof createAdminClient>, now = Date.now(), send = sendPush): Promise<{ sent: number }> {
  const today = todayIST(), tomorrow = addDays(today, 1);
  const { data: events, error } = await admin.from("events").select("id,title,event_date,start_time,deadline,venue")
    .or(`event_date.eq.${today},event_date.eq.${tomorrow},deadline.eq.${today}`);
  if (error) throw new Error(error.message);
  const due = dueReminders(events ?? [], now);
  if (!due.length) return { sent: 0 };

  const keys = await pushKeys(admin);
  let sent = 0;
  for (const r of due) {
    const { data: devices } = await admin.from("push_devices").select("endpoint,p256dh,auth").contains("event_ids", [r.eventId]).limit(1000);
    if (!devices?.length) continue;
    const { data: fresh } = await admin.from("push_sent")
      .upsert(devices.map((d) => ({ endpoint: d.endpoint, event_id: r.eventId, kind: r.key })), { onConflict: "endpoint,event_id,kind", ignoreDuplicates: true })
      .select("endpoint");
    const todo = new Set((fresh ?? []).map((x) => x.endpoint));
    const queue = (devices as Device[]).filter((d) => todo.has(d.endpoint));
    const worker = async () => {
      for (let d = queue.pop(); d; d = queue.pop()) {
        const res = await send(keys, d, { title: r.title, body: r.body, url: `/event/${r.eventId}`, tag: `${r.eventId}:${r.key}` });
        if (res === "sent") sent++;
        if (res === "gone") await admin.from("push_devices").delete().eq("endpoint", d.endpoint);
      }
    };
    await Promise.all(Array.from({ length: 10 }, worker));
  }
  return { sent };
}
