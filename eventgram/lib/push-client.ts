"use client";

import { readSaved } from "@/lib/saved";

const ON = "eg-remind";
const remember = (v: boolean) => { try { if (v) localStorage.setItem(ON, "1"); else localStorage.removeItem(ON); } catch {} };
const wanted = () => { try { return localStorage.getItem(ON) === "1"; } catch { return false; } };

export type PushState = "on" | "off" | "blocked" | "install" | "unsupported";

const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "=")), (c) => c.charCodeAt(0));
const current = async () => (await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription()) ?? null;
const post = (sub: PushSubscription, hello = false) =>
  fetch("/api/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON(), eventIds: readSaved(), hello }) });

export async function pushState(): Promise<PushState> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    return iOS ? "install" : "unsupported"; // iPhones only allow notifications from the Home Screen app
  }
  if (Notification.permission === "denied") return "blocked";
  return wanted() && Notification.permission === "granted" && (await current()) ? "on" : "off";
}

export async function turnOn(): Promise<"on" | "blocked" | "not_ready"> {
  if ((await Notification.requestPermission()) !== "granted") return "blocked";
  const res = await fetch("/api/push");
  if (!res.ok) return "not_ready";
  const { key } = await res.json();
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const reg = await navigator.serviceWorker.ready;
  await (await reg.pushManager.getSubscription())?.unsubscribe(); // start clean, in case the site's key changed
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  if (!(await post(sub, true)).ok) { await sub.unsubscribe(); return "not_ready"; }
  remember(true);
  return "on";
}

export async function turnOff(): Promise<void> {
  remember(false);
  const sub = await current();
  if (!sub) return;
  await fetch("/api/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
  await sub.unsubscribe();
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Tells the server which events are saved now. Does nothing while reminders are off. */
export function syncReminders(): void {
  if (!wanted() || !("serviceWorker" in navigator)) return;
  clearTimeout(timer);
  timer = setTimeout(async () => { try { const sub = await current(); if (sub) await post(sub); } catch {} }, 600);
}
