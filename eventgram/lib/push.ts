import "server-only";
import webpush from "web-push";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;
export type Device = { endpoint: string; p256dh: string; auth: string };

/** Only the browser makers' own push services, so nobody can use our server to call other addresses. */
export function isPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}

/** The site's notification keys. Made once, then kept in the database where only the server can read them. */
export async function pushKeys(admin: Admin): Promise<{ public_key: string; private_key: string }> {
  const read = () => admin.from("push_keys").select("public_key,private_key").eq("id", 1).maybeSingle();
  const { data, error } = await read();
  if (error) throw new Error(error.message);
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  await admin.from("push_keys").upsert({ id: 1, public_key: k.publicKey, private_key: k.privateKey }, { onConflict: "id", ignoreDuplicates: true });
  const again = await read();
  if (!again.data) throw new Error(again.error?.message ?? "Couldn't save notification keys");
  return again.data;
}

/** Sends one notification. "gone" means the person turned notifications off or removed the app. */
export async function sendPush(keys: { public_key: string; private_key: string }, d: Device, msg: { title: string; body: string; url: string; tag: string }): Promise<"sent" | "gone" | "failed"> {
  try {
    await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify(msg), {
      vapidDetails: { subject: "https://eventgram-eight.vercel.app", publicKey: keys.public_key, privateKey: keys.private_key },
      TTL: 3600, urgency: "high", timeout: 8000,
    });
    return "sent";
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    return code === 404 || code === 410 ? "gone" : "failed";
  }
}
