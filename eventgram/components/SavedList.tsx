"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { clashPairs } from "@/lib/clash";
import { fmtDate, fmtTime, lastDay, odState, sortEvents } from "@/lib/format";
import { EVENT_SELECT, type EventFull } from "@/lib/types";
import EventCard from "./EventCard";
import Reminders from "./Reminders";
import { useSaved } from "./SaveButton";

export default function SavedList({ today }: { today: string }) {
  const ids = useSaved();
  const [events, setEvents] = useState<EventFull[] | null>(null);

  useEffect(() => {
    if (!ids.length) { setEvents([]); return; }
    let live = true;
    createClient()
      .from("events")
      .select(EVENT_SELECT)
      .in("id", ids.slice(0, 200))
      .then(({ data }) => { if (live) setEvents(sortEvents((data ?? []) as unknown as EventFull[])); });
    return () => { live = false; };
  }, [ids]);

  if (events === null) return <p className="hint">Loading your saved events…</p>;

  const upcoming = events.filter((e) => lastDay(e) >= today);
  if (!upcoming.length)
    return (
      <div className="empty">
        <h2>Nothing saved yet</h2>
        <p>Tap Save on any event and it shows up here, sorted by date. Saved events stay on this phone.</p>
        <Link className="ghost press" href="/">Browse events</Link>
      </div>
    );

  const pairs = clashPairs(upcoming);
  return (
    <>
      <p className="count">Your list<small>{upcoming.length} saved · {upcoming.filter((e) => odState(e) === "yes").length} with OD</small></p>
      <Reminders />
      {pairs.length > 0 && (
        <section className="clash">
          <b>{pairs.length === 1 ? "Two of your events clash" : `${pairs.length} clashes in your list`}</b>
          <ul>
            {pairs.map(([a, b]) => (
              <li key={a.id + b.id}>
                <span>{fmtDate(a.event_date > b.event_date ? a.event_date : b.event_date)}</span>{" "}
                <Link href={`/event/${a.id}`}>{a.title}</Link> ({fmtTime(a.start_time)}) and <Link href={`/event/${b.id}`}>{b.title}</Link> ({fmtTime(b.start_time)})
              </li>
            ))}
          </ul>
          {pairs.some(([a, b]) => !a.end_time || !b.end_time) && <small>EventHub doesn&apos;t list end times, so this counts two hours for each event.</small>}
        </section>
      )}
      <div className="feed">
        {upcoming.map((e) => <EventCard key={e.id} e={e} today={today} />)}
      </div>
    </>
  );
}
