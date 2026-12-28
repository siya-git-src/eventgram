import { fmtTime } from "./format";
import type { EventRow } from "./types";

type R = Pick<EventRow, "id" | "title" | "event_date" | "start_time" | "deadline" | "venue">;
export type Reminder = { eventId: string; key: string; title: string; body: string };

const HOUR = 3600 * 1000;
/** India time → milliseconds. */
const at = (date: string, time: string) => Date.parse(`${date}T${time.slice(0, 5)}:00+05:30`);

/**
 * Reminders that should have gone out by now and are still useful:
 * - an hour before the event starts (8 AM on the day if it has no start time)
 * - 9 AM on the last day to register
 * The date and time are part of the key, so a rescheduled event gets a fresh reminder.
 */
export function dueReminders(events: R[], now: number): Reminder[] {
  const out: Reminder[] = [];
  for (const e of events) {
    const where = e.venue ? ` · ${e.venue}` : "";
    if (e.start_time) {
      const start = at(e.event_date, e.start_time);
      if (now >= start - HOUR && now < start)
        out.push({ eventId: e.id, key: `start:${e.event_date}T${e.start_time.slice(0, 5)}`, title: e.title, body: `Starts at ${fmtTime(e.start_time)}${where}` });
    } else if (now >= at(e.event_date, "08:00") && now < at(e.event_date, "12:00")) {
      out.push({ eventId: e.id, key: `start:${e.event_date}`, title: e.title, body: `It's today${where}` });
    }
    if (e.deadline && now >= at(e.deadline, "09:00") && now < at(e.deadline, "23:00"))
      out.push({ eventId: e.id, key: `reg:${e.deadline}`, title: `Last day to register: ${e.title}`, body: "Registration closes today. Tap to open the event." });
  }
  return out;
}
