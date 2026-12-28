"use client";

import { useEffect, useState } from "react";
import { clashes, type Timed } from "@/lib/clash";
import { fmtTime, lastDay, todayIST } from "@/lib/format";
import { syncReminders } from "@/lib/push-client";
import { readSaved, SAVED_EVT as EVT, SAVED_KEY as KEY } from "@/lib/saved";
import { createClient } from "@/lib/supabase/client";
import { toast } from "./Toast";

function writeSaved(ids: string[]) {
  try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch {}
  window.dispatchEvent(new Event(EVT));
}

export function useSaved(): string[] {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setIds(readSaved());
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVT, sync); window.removeEventListener("storage", sync); };
  }, []);
  return ids;
}

/** After saving, looks for other saved events at the same time. */
async function warnIfClash(id: string) {
  const others = readSaved().filter((x) => x !== id);
  if (!others.length) return;
  const { data } = await createClient().from("events").select("id,title,event_date,end_date,start_time,end_time").in("id", [id, ...others.slice(-199)]);
  const list = (data ?? []) as Timed[];
  const me = list.find((e) => e.id === id);
  const hit = me && list.filter((e) => lastDay(e) >= todayIST() && clashes(me, e));
  if (hit?.length) toast(`Saved, but it clashes with ${hit[0].title} (${fmtTime(hit[0].start_time)})${hit.length > 1 ? ` and ${hit.length - 1} more` : ""}`, 5000);
}

const icon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 3h12v18l-6-4-6 4z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
  </svg>
);

export default function SaveButton({ eventId, compact = false }: { eventId: string; compact?: boolean }) {
  const saved = useSaved().includes(eventId);
  function toggle() {
    const cur = readSaved();
    const next = cur.includes(eventId) ? cur.filter((x) => x !== eventId) : [...cur, eventId];
    writeSaved(next);
    toast(next.includes(eventId) ? "Saved" : "Removed from saved");
    syncReminders();
    if (next.includes(eventId)) warnIfClash(eventId).catch(() => {});
  }
  return (
    <button type="button" className={"iconbtn press" + (compact ? " sq" : "")} aria-pressed={saved} onClick={toggle}
      aria-label={saved ? "Saved" : "Save"} title={saved ? "Saved" : "Save"}>
      {icon}
      {!compact && (saved ? "Saved" : "Save")}
    </button>
  );
}
