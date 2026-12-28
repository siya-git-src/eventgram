"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { usualCategory } from "@/lib/clubs";
import { createClient } from "@/lib/supabase/client";
import { tidyPhone } from "@/lib/phone";
import { clubName, fmtDate, whenText } from "@/lib/format";
import type { Club, EventFull } from "@/lib/types";
import { toast } from "./Toast";

const t5 = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

/**
 * What a club fills in: OD, timings, registration closing date, a contact number and highlights. Everything else (name, date, venue, poster) comes from EventHub.
 * Events that aren't on EventHub also need those basics typed in.
 */
export default function ClubEventEditor({
  event, clubs, isOwner, today,
}: {
  event: EventFull | null;
  clubs: Pick<Club, "id" | "name">[];
  isOwner: boolean;
  today: string;
}) {
  const router = useRouter();
  const creating = !event;
  const custom = creating || event.source === "club";

  const [f, setF] = useState({
    club_id: event ? event.club_id ?? (isOwner ? "" : clubs[0]?.id ?? "") : clubs.length === 1 ? clubs[0].id : "",
    title: event?.title ?? "",
    event_date: event?.event_date ?? "",
    start_time: t5(event?.start_time),
    end_time: t5(event?.end_time),
    venue: event?.venue ?? "",
    fee: event ? String(event.fee || "") : "",
    od_status: (event?.od_status ?? "") as "yes" | "no" | "",
    od_from: t5(event?.od_from),
    od_to: t5(event?.od_to),
    deadline: event?.deadline ?? "",
    contact: event?.contact ?? "",
    highlights: event?.highlights ?? "",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (custom) {
      if (!f.club_id) return setErr("Pick which club this event belongs to.");
      const missing = [!f.title.trim() && "event name", !f.event_date && "date", !f.venue.trim() && "venue"].filter(Boolean);
      if (missing.length) return setErr(`Add the ${missing.join(", ")}.`);
      if (creating && f.event_date < today) return setErr("Pick today or a later date.");
    }
    const od = f.od_status === "yes";
    if (od && f.od_from && f.od_to && f.od_to <= f.od_from) return setErr("OD until should be later than OD from.");

    const eventDate = custom ? f.event_date : event!.event_date;
    if (f.deadline && f.deadline > eventDate) return setErr(`Registration should close on or before the event date (${fmtDate(eventDate)}).`);
    const contact = f.contact.trim() ? tidyPhone(f.contact) : null;
    if (f.contact.trim() && !contact) return setErr("The contact number should be a 10-digit mobile number.");

    setBusy(true);
    const supabase = createClient();
    const details = {
      end_time: f.end_time || null,
      od_status: f.od_status || null,
      od_from: od ? f.od_from || null : null,
      od_to: od ? f.od_to || null : null,
      deadline: f.deadline || null,
      contact,
      highlights: f.highlights.trim() || null,
      club_updated_at: new Date().toISOString(),
    };
    const basics = custom
      ? { title: f.title.trim(), event_date: f.event_date, venue: f.venue.trim(), fee: Math.max(0, parseInt(f.fee || "0", 10) || 0), start_time: f.start_time || null }
      : event!.start_time ? {} : { start_time: f.start_time || null }; // EventHub's time wins when it has one

    try {
      let id = event?.id;
      if (creating) {
        const { data: { user } } = await supabase.auth.getUser();
        const category = usualCategory(clubs.find((c) => c.id === f.club_id)?.name) ?? "other";
        const { data, error } = await supabase.from("events")
          .insert({ source: "club", created_by: user?.id, club_id: f.club_id, category, ...basics, ...details }).select("id").single();
        if (error) throw error;
        id = data.id as string;
      } else {
        const { data, error } = await supabase.from("events").update({ ...basics, ...details }).eq("id", id!).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("not_allowed");
      }
      toast("Saved · live on the feed");
      router.push(`/event/${id}`);
      router.refresh();
    } catch (x: unknown) {
      const m = x instanceof Error ? x.message : (x as { message?: string })?.message ?? "Something went wrong";
      setErr(/not_allowed|row-level security|permission/i.test(m)
        ? "This event belongs to another club, so your login can't change it."
        : m);
      setBusy(false);
    }
  }

  async function remove() {
    if (!event) return;
    if (!confirmDelete) return setConfirmDelete(true);
    setBusy(true);
    const { error } = await createClient().from("events").delete().eq("id", event.id);
    if (error) { setErr(error.message); setBusy(false); return; }
    toast("Event deleted");
    router.push("/club");
    router.refresh();
  }

  return (
    <>
      <Link className="ghost press back" href="/club">← {isOwner ? "All events" : "Your events"}</Link>
      <form className="form" onSubmit={save} noValidate>
        <h1>{creating ? <>Add an <span>event</span></> : event.title}</h1>
        {!creating && <p className="hint">{clubName(event)} · {whenText(event)}{event.venue ? ` · ${event.venue}` : ""}</p>}

        {creating && clubs.length > 1 && (
          <label className="field" htmlFor="club">
            Club
            <select id="club" value={f.club_id} onChange={(e) => set("club_id", e.target.value)}>
              {!f.club_id && <option value="">Pick a club</option>}
              {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}

        {custom && (
          <>
            <label className="field" htmlFor="title">
              Event name
              <input id="title" maxLength={120} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Intro to PCB Design" />
            </label>
            <div className="grid2">
              <label className="field" htmlFor="date">
                Date
                <input id="date" type="date" min={creating ? today : undefined} value={f.event_date} onChange={(e) => set("event_date", e.target.value)} />
              </label>
              <label className="field" htmlFor="venue">
                Venue
                <input id="venue" maxLength={80} value={f.venue} onChange={(e) => set("venue", e.target.value)} placeholder="e.g. Anna Auditorium" />
              </label>
            </div>
            <label className="field" htmlFor="fee">
              Entry fee (₹)
              <input id="fee" type="number" inputMode="numeric" min={0} step={10} value={f.fee} onChange={(e) => set("fee", e.target.value)} placeholder="0 for free" />
            </label>
          </>
        )}

        <fieldset className="seg">
          <legend>Does this event give OD?</legend>
          {([["yes", "Yes"], ["no", "No"], ["", "Not sure yet"]] as const).map(([v, label]) => (
            <label key={v || "unsure"}>
              <input type="radio" name="od_status" value={v} checked={f.od_status === v} onChange={() => set("od_status", v)} /> {label}
            </label>
          ))}
        </fieldset>
        {f.od_status === "yes" && (
          <div className="odbox">
            <div className="grid2">
              <label className="field" htmlFor="od_from">OD from<input id="od_from" type="time" value={f.od_from} onChange={(e) => set("od_from", e.target.value)} /></label>
              <label className="field" htmlFor="od_to">OD until<input id="od_to" type="time" value={f.od_to} onChange={(e) => set("od_to", e.target.value)} /></label>
            </div>
          </div>
        )}

        <div className="grid2">
          <label className="field" htmlFor="start">
            Event starts
            <input id="start" type="time" value={f.start_time} disabled={!custom && !!event?.start_time} onChange={(e) => set("start_time", e.target.value)} />
          </label>
          <label className="field" htmlFor="end">
            Event ends
            <input id="end" type="time" value={f.end_time} onChange={(e) => set("end_time", e.target.value)} />
          </label>
        </div>
        {!custom && !!event?.start_time && <p className="hint">The start time comes from EventHub. To change it, change it there.</p>}

        <div className="grid2">
          <label className="field" htmlFor="deadline">
            Registration closes
            <input id="deadline" type="date" max={custom ? f.event_date || undefined : event!.event_date} value={f.deadline} onChange={(e) => set("deadline", e.target.value)} />
          </label>
          <label className="field" htmlFor="contact">
            Contact number
            <input id="contact" type="tel" inputMode="tel" autoComplete="off" maxLength={20} value={f.contact} onChange={(e) => set("contact", e.target.value)} placeholder="e.g. 98765 43210" />
          </label>
        </div>
        <p className="hint">Anyone who opens the event can see the contact number.</p>

        <label className="field" htmlFor="highlights">
          Highlights
          <textarea id="highlights" maxLength={1200} value={f.highlights} onChange={(e) => set("highlights", e.target.value)} placeholder="Prizes, speakers, what you'll learn, what to bring, food…" />
        </label>

        {err && <p className="err">{err}</p>}
        <button className="btn press" disabled={busy}>{busy ? "Saving…" : creating ? "Publish event" : "Save"}</button>
        {!creating && custom && (
          <button type="button" className="ghost danger press" style={{ justifyContent: "center" }} disabled={busy} onClick={remove}>
            {confirmDelete ? "Tap again to delete this event for good" : "Delete event"}
          </button>
        )}
      </form>
    </>
  );
}
