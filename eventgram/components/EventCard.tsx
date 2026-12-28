import Link from "next/link";
import { CATEGORIES, clubName, deadlineInfo, fmtDate, fmtDateRange, fmtTime, lastDay, odState, odTimes, vitiansCanJoin } from "@/lib/format";
import type { EventFull } from "@/lib/types";
import EventMedia from "./EventMedia";
import RegisterLink from "./RegisterLink";
import SaveButton from "./SaveButton";
import ShareButton from "./ShareButton";

export function shareText(e: Pick<EventFull, "title" | "event_date" | "od_status" | "source">) {
  return `${e.title} · ${fmtDate(e.event_date)}${odState(e) === "yes" ? " · OD given" : ""} · on Eventgram`;
}

export function ClosesBand({ e, today, compact = false }: { e: Pick<EventFull, "deadline">; today: string; compact?: boolean }) {
  const d = deadlineInfo(e, today);
  const cls = compact ? " small" : "";
  if (d.kind === "unknown")
    return <div className={"closes unknown" + cls}><span>{compact ? "Reg. closes" : "Registrations close"}</span><b>{compact ? "Not announced" : "Date not announced yet"}</b></div>;
  if (d.kind === "closed")
    return <div className={"closes over" + cls}><span>Registrations</span><b>{compact ? "Closed" : `Closed on ${fmtDate(d.date)}`}</b></div>;
  const left = d.days === 0 ? "today" : d.days === 1 ? "tomorrow" : `${d.days} days left`;
  return (
    <div className={"closes" + (d.days <= 2 ? " soon" : "") + cls}>
      <span>{compact ? "Reg. closes" : "Registrations close"}</span>
      <b>{compact ? (d.days <= 1 ? left : `${fmtDate(d.date).split(", ")[1]} · ${d.days}d`) : `${fmtDate(d.date)} · ${left}`}</b>
    </div>
  );
}

/** Small card, two per row on phones. `preview` renders it without links or buttons (used on the club desk). */
export default function EventCard({ e, today, preview = false }: { e: EventFull; today: string; preview?: boolean }) {
  const club = clubName(e);
  const over = lastDay(e) < today;
  const c = CATEGORIES[e.category] ?? CATEGORIES.other;
  const od = odState(e) === "yes";
  const hasPoster = e.media?.some((m) => m.kind === "poster");
  const media = <EventMedia e={e} compact />;
  return (
    <article className="card" style={{ "--cat": c.sw.bg } as React.CSSProperties}>
      {preview ? media : <Link href={`/event/${e.id}`} aria-label={`Open ${e.title}`}>{media}</Link>}
      <div className="cardbody">
        {(hasPoster || preview) && (preview ? <span className="ctitle">{e.title}</span> : <Link className="ctitle" href={`/event/${e.id}`}>{e.title}</Link>)}
        <span className="cclub">{club}</span>
        <span className="cmeta">
          <b>{fmtDateRange(e)}</b>{e.start_time ? " · " + fmtTime(e.start_time) : ""}
        </span>
        {e.venue && <span className="cmeta cvenue">{e.venue}</span>}
        {(od && e.od_from) || !vitiansCanJoin(e.open_to) ? (
          <span className="cmeta">
            {od && e.od_from && <span className="odline">OD {odTimes(e)}</span>}
            {!vitiansCanJoin(e.open_to) && <span className="nonvit">Non-VITians only</span>}
          </span>
        ) : null}
        {e.hook && <p className="hook">{e.hook}</p>}
        {!preview && (
          <div className="cactions">
            <SaveButton eventId={e.id} compact />
            <ShareButton eventId={e.id} text={shareText(e)} compact />
            {!over && <RegisterLink title={e.title} label="Register" className="reg press sm" />}
          </div>
        )}
      </div>
      {over ? <div className="closes over small"><span>Event</span><b>Ended</b></div> : <ClosesBand e={e} today={today} compact />}
    </article>
  );
}
