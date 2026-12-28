import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { isClubsEvent } from "@/lib/claim";
import { isEventHubPoster, todayIST } from "@/lib/format";
import { describeNetworkError, EventHubLoginError, EventHubSession } from "./client";
import { describeSources, pickPosters, postersOn, type Poster } from "./poster";
import { cleanOrganiser, guessCategory, looksLikeLoginPage, parseDashboard, parseDetail } from "./parse";

/** How often the feed refreshes on its own when people open it. */
const STALE_AFTER_MS = 3 * 60 * 60 * 1000;
/** A run that started this recently and hasn't finished is still going; don't start another. */
const RUNNING_FOR_MS = 10 * 60 * 1000;
/** Event pages read per run. Keeps each run short and gentle on EventHub; the rest are read next run. */
const DETAIL_BUDGET = 80;
/** Re-read an event's own page once a day to pick up time and description changes. */
const DETAIL_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const PAUSE_MS = 200;
/** Stop reading event pages after this long, so the run always has time to save before the server cuts it off at 60 s. */
const DETAIL_TIME_MS = 35 * 1000;
/** Posters are saved last; whatever isn't done by now waits for the next run. */
const POSTER_TIME_MS = 50 * 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type SyncResult = { ok: boolean; message: string; added: number; updated: number; removed: number };

type Existing = {
  category: string;
  id: string; eventhub_eid: string; club_id: string | null; title: string; event_date: string; end_date: string | null; venue: string;
  fee: number; open_to: string | null; team_size: string | null; start_time: string | null; description: string;
  eh_conducted_by: string | null; eh_detail_at: string | null; media: { id: string; path: string }[] | null;
};

export function syncConfigured(): boolean {
  return !!(process.env.EVENTHUB_USERNAME && process.env.EVENTHUB_PASSWORD && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

const BAD_LOGIN = "EventHub didn't accept the sync account's username or password.";
const deployTag = () => (process.env.VERCEL_DEPLOYMENT_ID ? `[${process.env.VERCEL_DEPLOYMENT_ID.slice(-6)}]` : "");

/**
 * Did the newest run fail because of the password? Then trying again can't work and could lock the VTOP account.
 * Changing the password on Vercel means a new deployment, which has a new tag, so that clears this by itself.
 */
function loginBlocked(run: { finished_at: string | null; message?: string | null } | undefined, now: number): boolean {
  if (!run?.finished_at || !run.message?.startsWith(BAD_LOGIN)) return false;
  const tag = deployTag();
  return tag ? run.message.includes(tag) : now - new Date(run.finished_at).getTime() < 10 * 60 * 1000;
}

/** Runs a sync if the last good one is older than a few hours and none is running. */
export async function syncIfStale(): Promise<void> {
  if (!syncConfigured()) return;
  const admin = createAdminClient();
  const { data: last } = await admin.from("sync_runs").select("started_at, finished_at, ok, message").order("started_at", { ascending: false }).limit(5);
  const now = Date.now();
  const running = (last ?? []).some((r) => !r.finished_at && now - new Date(r.started_at).getTime() < RUNNING_FOR_MS);
  const lastGood = (last ?? []).find((r) => r.ok && r.finished_at);
  const lastTry = (last ?? [])[0];
  if (running || loginBlocked(lastTry, now)) return;
  if (lastGood && now - new Date(lastGood.finished_at!).getTime() < STALE_AFTER_MS) return;
  // After a failure, wait an hour before trying again by itself.
  if (lastTry && !lastTry.ok && lastTry.finished_at && now - new Date(lastTry.finished_at).getTime() < 60 * 60 * 1000) return;
  await runSync();
}

/**
 * Older syncs saved everything after "Conducted By", including the sync account's own team list, as the organiser.
 * Cut those down to the organiser's name. Runs before EventHub is contacted, so it works even when EventHub is down.
 */
async function cleanSavedNames(admin: ReturnType<typeof createAdminClient>): Promise<void> {
  const { data } = await admin.from("events").select("id,eh_conducted_by").eq("source", "eventhub");
  for (const r of (data ?? []) as { id: string; eh_conducted_by: string | null }[]) {
    const name = cleanOrganiser(r.eh_conducted_by ?? null);
    if (name === (r.eh_conducted_by ?? null)) continue;
    const { error } = await admin.from("events").update({ eh_conducted_by: name }).eq("id", r.id);
    if (error) throw new Error(error.message);
  }
}

/** Saves a poster and swaps out the old EventHub one. Returns false if nothing changed or it couldn't be saved. */
async function savePoster(admin: ReturnType<typeof createAdminClient>, eventId: string, p: Poster, media: { id: string; path: string }[]): Promise<boolean> {
  try {
    const old = media.filter((m) => isEventHubPoster(m.path));
    const path = `${eventId}/eventhub/${p.hash}.jpg`;
    if (old.some((m) => m.path === path)) return false;
    const up = await admin.storage.from("media").upload(path, p.data, { contentType: "image/jpeg", cacheControl: "31536000", upsert: true });
    if (up.error) return false;
    const { error } = await admin.from("event_media").insert({ event_id: eventId, kind: "poster", path, position: 1000 });
    if (error) return false;
    if (old.length) {
      await admin.from("event_media").delete().in("id", old.map((m) => m.id));
      await admin.storage.from("media").remove(old.map((m) => m.path));
    }
    return true;
  } catch {
    return false;
  }
}

type Deps = { admin?: ReturnType<typeof createAdminClient>; hub?: EventHubSession; today?: string };

export async function runSync(deps: Deps = {}): Promise<SyncResult> {
  const admin = deps.admin ?? createAdminClient();
  const { data: run } = await admin.from("sync_runs").insert({}).select("id").single();
  const finish = async (r: SyncResult) => {
    if (run) await admin.from("sync_runs").update({ finished_at: new Date().toISOString(), ...r }).eq("id", run.id);
    return r;
  };

  const username = process.env.EVENTHUB_USERNAME;
  const password = process.env.EVENTHUB_PASSWORD;
  if (!username || !password) {
    return finish({ ok: false, message: "EVENTHUB_USERNAME and EVENTHUB_PASSWORD aren't set on the server.", added: 0, updated: 0, removed: 0 });
  }

  try {
    await cleanSavedNames(admin);
    const started = Date.now();
    const hub = deps.hub ?? new EventHubSession();
    const dashboard = await hub.login(username, password);
    const { events: listed, unreadable } = parseDashboard(dashboard);
    if (listed.length === 0) {
      return finish({ ok: false, message: "Signed in, but EventHub's page had no events I could read. Nothing was changed.", added: 0, updated: 0, removed: 0 });
    }

    const today = deps.today ?? todayIST();
    const nowIso = new Date().toISOString();
    const last = (x: { date?: string; event_date?: string; endDate?: string | null; end_date?: string | null }) =>
      x.endDate ?? x.end_date ?? x.date ?? x.event_date ?? "";
    // Everything EventHub lists goes in. Upcoming events first, so they get their details read first.
    const wanted = listed.slice().sort((a, b) => Number(last(b) >= today) - Number(last(a) >= today) || a.date.localeCompare(b.date));

    const [{ data: existingRows, error: exErr }, { data: clubs }] = await Promise.all([
      admin.from("events")
        .select("id,category,eventhub_eid,club_id,title,event_date,end_date,venue,fee,open_to,team_size,start_time,description,eh_conducted_by,eh_detail_at,media:event_media(id,path)")
        .eq("source", "eventhub"),
      admin.from("clubs").select("id, name, eventhub_names"),
    ]);
    if (exErr) throw new Error(exErr.message);
    const existing = new Map((existingRows as Existing[] ?? []).map((r) => [r.eventhub_eid, r]));

    // Match EventHub's "Conducted By" (e.g. "VITSOL") to a club the owner set up.
    const clubFor = (conductedBy: string | null) => {
      const hit = (clubs ?? []).find((c) => isClubsEvent(c as { name: string; eventhub_names: string[] }, conductedBy));
      return hit ? (hit.id as string) : null;
    };

    let added = 0, updated = 0, removed = 0, detailsRead = 0, detailsSkipped = 0;
    const toInsert: Record<string, unknown>[] = [];
    const found = new Map<string, Poster[]>(); // pictures on each event page we read
    let firstBare = ""; // what the first page without a poster had on it, to help fix things

    for (const x of wanted) {
      if (x.title.length < 2) continue;
      const ex = existing.get(x.key);
      // Only events with a View button have a page to read.
      const badName = !!ex && ex.eh_conducted_by !== cleanOrganiser(ex.eh_conducted_by); // saved with button text in it
      const stale = !ex || badName || !ex.eh_detail_at || Date.now() - new Date(ex.eh_detail_at).getTime() > DETAIL_MAX_AGE_MS;
      // Also read pages of events that have no poster yet, in case the club has added one.
      const noPoster = !ex?.media?.some((m) => isEventHubPoster(m.path));
      const needDetail = !!x.eid && ((last(x) >= today && stale) || !ex?.eh_detail_at || noPoster);
      let detail = null;
      if (needDetail) {
        if (detailsRead < DETAIL_BUDGET && Date.now() - started < DETAIL_TIME_MS) {
          if (detailsRead > 0) await sleep(PAUSE_MS);
          let html = await hub.eventPage(x.eid!);
          if (looksLikeLoginPage(html)) {
            await hub.login(username, password); // session ran out: sign in again once
            html = await hub.eventPage(x.eid!);
          }
          detail = parseDetail(html);
          const pics = await postersOn(html, hub);
          if (pics.length) found.set(x.key, pics);
          else if (!firstBare) firstBare = describeSources(html);
          detailsRead++;
        } else {
          detailsSkipped++;
        }
      }

      const base = {
        title: x.title.slice(0, 200),
        event_date: x.date,
        end_date: x.endDate,
        venue: x.venue,
        fee: x.fee,
        open_to: x.openTo || null,
        team_size: x.team,
        ...(detail
          ? {
              description: detail.description,
              eh_conducted_by: detail.conductedBy,
              eh_detail_at: nowIso,
              ...(detail.time ? { start_time: detail.time } : {}),
            }
          : {}),
      };

      if (!ex) {
        toInsert.push({
          source: "eventhub",
          eventhub_eid: x.key,
          category: guessCategory(x.title, detail?.description, detail?.conductedBy),
          club_id: clubFor(detail?.conductedBy ?? null),
          description: "",
          last_seen_at: nowIso,
          ...base,
        });
      } else {
        const category = guessCategory(x.title, detail?.description ?? ex.description, detail?.conductedBy ?? ex.eh_conducted_by);
        const changed = category !== ex.category ||
          ex.title !== base.title || ex.event_date !== base.event_date || (ex.end_date ?? null) !== base.end_date || ex.venue !== base.venue || ex.fee !== base.fee ||
          (ex.open_to ?? null) !== base.open_to || (ex.team_size ?? null) !== base.team_size ||
          (detail && ((detail.time && (ex.start_time ?? "").slice(0, 5) !== detail.time) || ex.description !== detail.description || ex.eh_conducted_by !== detail.conductedBy));
        const claim = ex.club_id ? null : clubFor(detail?.conductedBy ?? ex.eh_conducted_by);
        // Skip unchanged events so a run with hundreds of events stays quick.
        if (!changed && !claim && !detail) continue;
        const { error } = await admin.from("events").update({ ...base, category, ...(claim ? { club_id: claim } : {}) }).eq("id", ex.id);
        if (error) throw new Error(error.message);
        if (changed || claim) updated++;
      }
    }

    // Stamp everything on EventHub right now with this run's time. The feed shows only events with the newest stamp,
    // so it always matches EventHub's current list.
    const stillListed = listed.map((x) => existing.get(x.key)?.id).filter((id): id is string => !!id);
    for (let i = 0; i < stillListed.length; i += 100) {
      const { error } = await admin.from("events").update({ last_seen_at: nowIso }).in("id", stillListed.slice(i, i + 100));
      if (error) throw new Error(error.message);
    }

    const idFor = new Map([...existing].map(([key, r]) => [key, r.id]));
    // New events go in batches, so a first run with hundreds of past events is still quick.
    for (let i = 0; i < toInsert.length; i += 200) {
      const { data: fresh, error } = await admin.from("events").insert(toInsert.slice(i, i + 200)).select("id,eventhub_eid");
      if (error) throw new Error(error.message);
      for (const r of (fresh ?? []) as { id: string; eventhub_eid: string }[]) idFor.set(r.eventhub_eid, r.id);
    }
    added = toInsert.length;

    // Upcoming events that vanished from EventHub were cancelled or unpublished: remove them.
    // Safety: if most of them vanished at once, EventHub probably changed its page, so change nothing.
    const listedIds = new Set(listed.map((x) => x.key));
    const gone = [...existing.values()].filter((r) => last(r) >= today && !listedIds.has(r.eventhub_eid));
    const upcomingKnown = [...existing.values()].filter((r) => last(r) >= today).length;
    let note = "";
    const suspicious = (gone.length > 2 && gone.length > upcomingKnown * 0.5) || (upcomingKnown > 1 && gone.length === upcomingKnown);
    if (gone.length && !suspicious) {
      const { error } = await admin.from("events").delete().in("id", gone.map((r) => r.id));
      if (error) throw new Error(error.message);
      removed = gone.length;
    } else if (gone.length) {
      note = ` ${gone.length} events disappeared from EventHub at once, so I left them in place to be safe.`;
    }

    // Posters last: if one fails, the events themselves are already saved.
    // With only a few pages read, a shared banner can't be told apart by counting. Look at up to two events whose
    // poster we already have: any other picture on their pages is EventHub's own decoration.
    const decoration = new Set<string>();
    if (found.size > 0 && found.size < 8) {
      const known = wanted.filter((x) => x.eid && !found.has(x.key) && existing.get(x.key)?.media?.some((m) => isEventHubPoster(m.path))).slice(0, 2);
      for (const x of known) {
        const saved = existing.get(x.key)!.media!.map((m) => m.path);
        for (const p of await postersOn(await hub.eventPage(x.eid!), hub)) if (!saved.some((path) => path.includes(p.hash))) decoration.add(p.hash);
      }
    }
    const posters = [...pickPosters(found, decoration)];
    let postersSaved = 0;
    const worker = async () => {
      for (let p = posters.pop(); p && Date.now() - started < POSTER_TIME_MS; p = posters.pop()) {
        const id = idFor.get(p[0]);
        if (id && (await savePoster(admin, id, p[1], existing.get(p[0])?.media ?? []))) postersSaved++;
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (postersSaved) note += ` Saved ${postersSaved} new poster${postersSaved === 1 ? "" : "s"}.`;
    else if (!found.size && detailsRead > 5) note += ` No posters found. The first page had: ${firstBare}.`;

    const more = detailsSkipped ? ` ${detailsSkipped} event pages will be read next time.` : "";
    const upcoming = listed.filter((x) => last(x) >= today).length;
    if (unreadable.length) note += ` Couldn't read the date on: ${unreadable.slice(0, 5).join(", ")}${unreadable.length > 5 ? "…" : ""}.`;
    return finish({ ok: true, message: `Read ${listed.length} EventHub events (${upcoming} today or later).${more}${note}`, added, updated, removed });
  } catch (e) {
    const msg = e instanceof EventHubLoginError
      ? `${BAD_LOGIN} Update EVENTHUB_USERNAME / EVENTHUB_PASSWORD on Vercel and redeploy. ${deployTag()}`.trim()
      : `Sync stopped: ${describeNetworkError(e)}`;
    return finish({ ok: false, message: msg, added: 0, updated: 0, removed: 0 });
  }
}

/** Every tap on refresh reads all of EventHub, except taps within a few seconds of the last one (it's your account doing the asking). */
const REFRESH_COOLDOWN_MS = 30 * 1000;
/** Same after a failed try, so a wrong password can't be sent over and over. */
const RETRY_COOLDOWN_MS = 30 * 1000;

export type RefreshResult =
  | { state: "running" }
  | { state: "fresh"; minutesAgo: number }
  | { state: "failed" }
  | { state: "login" }
  | { state: "done"; result: SyncResult }
  | { state: "off" };

/** What the refresh button in the header calls. */
export async function syncOnRequest(): Promise<RefreshResult> {
  if (!syncConfigured()) return { state: "off" };
  const admin = createAdminClient();
  const { data: last } = await admin.from("sync_runs").select("started_at, finished_at, ok, message").order("started_at", { ascending: false }).limit(5);
  const now = Date.now();
  if ((last ?? []).some((r) => !r.finished_at && now - new Date(r.started_at).getTime() < RUNNING_FOR_MS)) return { state: "running" };
  const recent = (last ?? []).find((r) => r.finished_at);
  if (loginBlocked(recent, now)) return { state: "login" };
  const since = recent ? now - new Date(recent.finished_at!).getTime() : Infinity;
  if (recent && !recent.ok && since < RETRY_COOLDOWN_MS) return { state: "failed" };
  if (recent?.ok && since < REFRESH_COOLDOWN_MS) {
    return { state: "fresh", minutesAgo: Math.floor((now - new Date(recent.finished_at!).getTime()) / 60000) };
  }
  return { state: "done", result: await runSync({ admin }) };
}
