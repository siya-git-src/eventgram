"use client";

import { useEffect, useState } from "react";
import { pushState, syncReminders, turnOff, turnOn, type PushState } from "@/lib/push-client";
import { toast } from "./Toast";

/** The reminders switch at the top of Saved. */
export default function Reminders() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushState().then(setState, () => setState("unsupported")); syncReminders(); }, []);
  if (!state) return null;

  async function flip() {
    setBusy(true);
    try {
      if (state === "on") { await turnOff(); setState("off"); toast("Reminders off"); }
      else {
        const r = await turnOn();
        if (r === "not_ready") toast("Reminders aren't set up on the site yet", 4000);
        else setState(r === "blocked" ? await pushState() : r);
      }
    } catch { toast("Couldn't change reminders. Try again.", 3000); }
    setBusy(false);
  }

  const text = {
    on: "On for this phone. You'll get one an hour before each saved event, and on the last day to register if the club has added it.",
    off: "Get a notification an hour before each event you save.",
    blocked: "Notifications are blocked for Eventgram. Allow them in your browser's site settings, then come back here.",
    install: "On iPhone, first add Eventgram to your Home Screen: tap Share, then Add to Home Screen. Open it from there, save your events, and turn reminders on.",
    unsupported: "This browser can't show reminders. Try Chrome, or use Add to calendar on an event.",
  }[state];
  return (
    <section className="remind">
      <div><b>Reminders</b><p>{text}</p></div>
      {(state === "on" || state === "off") && (
        <button type="button" className={"press " + (state === "on" ? "ghost" : "btn")} disabled={busy} aria-pressed={state === "on"} onClick={flip}>
          {busy ? "…" : state === "on" ? "Turn off" : "Turn on"}
        </button>
      )}
    </section>
  );
}
