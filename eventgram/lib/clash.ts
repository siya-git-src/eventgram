import { lastDay } from "./format";
import type { EventRow } from "./types";

export type Timed = Pick<EventRow, "id" | "title" | "event_date" | "start_time" | "end_time"> & { end_date?: string | null };

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

/** Minutes of the day an event takes up. EventHub gives no end time, so count two hours when it's missing. */
function span(e: Timed): [number, number] | null {
  if (!e.start_time) return null;
  const a = mins(e.start_time);
  let b = e.end_time ? mins(e.end_time) : a + 120;
  if (b <= a) b += 1440; // runs past midnight
  return [a, b];
}

/** Do two events overlap? Events without a start time never count, because there's nothing to compare. */
export function clashes(x: Timed, y: Timed): boolean {
  if (x.id === y.id) return false;
  const a = span(x), b = span(y);
  if (!a || !b) return false;
  const day = (iso: string) => Date.parse(iso + "T00:00:00Z") / 60000;
  // Multi-day events take the same hours on each of their days.
  for (let d = day(x.event_date), n = 0; d <= day(lastDay(x)) && n < 60; d += 1440, n++)
    for (let f = day(y.event_date), k = 0; f <= day(lastDay(y)) && k < 60; f += 1440, k++)
      if (d + a[0] < f + b[1] && f + b[0] < d + a[1]) return true;
  return false;
}

/** Every overlapping pair in a list. */
export function clashPairs<T extends Timed>(list: T[]): [T, T][] {
  const out: [T, T][] = [];
  list.forEach((x, i) => list.slice(i + 1).forEach((y) => { if (clashes(x, y)) out.push([x, y]); }));
  return out;
}
