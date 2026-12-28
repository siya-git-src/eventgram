"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "./Toast";

const icon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M20 11a8 8 0 0 0-14.3-4.9M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9M20 20v-4h-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Asks the server to pull the latest events from EventHub, then reloads the page's data. */
export default function RefreshButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (busy) return;
    setBusy(true);
    toast("Checking EventHub…", 60000);
    try {
      const res = await fetch("/api/refresh", { method: "POST" });
      const r = await res.json();
      if (r.state === "done" && r.result.ok) {
        const n = r.result.added;
        toast(n ? `Up to date · ${n} new event${n === 1 ? "" : "s"}` : "Up to date · nothing new");
      } else if (r.state === "login" || (r.state === "done" && /username or password/.test(r.result.message))) {
        toast("EventHub login needs updating (site owner)", 4000);
      } else if (r.state === "done" || r.state === "failed") {
        toast("Couldn't update from EventHub. Try again in a minute.", 4000);
      } else if (r.state === "fresh") {
        toast(r.minutesAgo < 1 ? "Already up to date (checked just now)" : `Already up to date (checked ${r.minutesAgo} min ago)`);
      } else if (r.state === "running") {
        toast("Already checking EventHub, give it a minute");
      } else {
        toast("Refreshed");
      }
    } catch {
      toast("No connection. Try again.", 3000);
    } finally {
      router.refresh();
      setBusy(false);
    }
  }

  return (
    <button type="button" className={"mode refresh press" + (busy ? " spin" : "")} onClick={refresh} disabled={busy}
      aria-label="Get the latest events from EventHub" title="Get the latest events from EventHub">
      {icon}
    </button>
  );
}
