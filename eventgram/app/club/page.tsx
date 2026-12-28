import Link from "next/link";
import ClubDesk from "@/components/ClubDesk";
import { claimEvents } from "@/lib/claim";
import { sortEvents, todayIST } from "@/lib/format";
import { getRole } from "@/lib/queries";
import { EVENT_SELECT, type EventFull } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ClubHome() {
  const { supabase, user, isOwner, club } = await getRole();

  if (!isOwner && !club) {
    return (
      <main className="wrap page">
        <div className="empty">
          <h2>Clubs only</h2>
          <p>You&apos;re logged in as {user?.email}, which isn&apos;t a club login. Log out and use your club&apos;s username.</p>
          <form action="/auth/signout" method="post"><button className="ghost press">Log out</button></form>
        </div>
      </main>
    );
  }

  if (!isOwner && club) await claimEvents(club).catch(() => {}); // pick up anything new from EventHub first
  let query = supabase.from("events").select(EVENT_SELECT).or(`event_date.gte.${todayIST()},end_date.gte.${todayIST()}`).order("event_date").limit(500);
  // A club sees its own events and nothing else.
  if (!isOwner && club) query = query.eq("club_id", club.id);
  const { data } = await query;
  const events = sortEvents((data ?? []) as unknown as EventFull[]);

  return (
    <main className="wrap page">
      <section className="desk">
        <h1 className="deskh">Club <span>desk</span></h1>
        <p className="hint">
          Events and posters come in from EventHub on their own. Open one to add what EventHub leaves out: OD, timings, when registration closes, a contact number and highlights.
          It goes live on the feed straight away.
        </p>
        <div className="whoami">
          <span>{isOwner ? <>Logged in as the <b>owner</b> · you see every club&apos;s events</> : <>Logged in as <b>{club!.name}</b></>}</span>
          <span className="actions">
            {isOwner && <Link className="ghost press" href="/owner">Clubs &amp; sync</Link>}
            <form action="/auth/signout" method="post"><button className="ghost press">Log out</button></form>
          </span>
        </div>
        <ClubDesk events={events} own={isOwner ? null : club!.name} />
        <Link className="ghost press" href="/club/events/new" style={{ alignSelf: "flex-start" }}>Event not on EventHub? Add it here</Link>
      </section>
    </main>
  );
}
