-- Run this once in Supabase: SQL Editor → New query → paste → Run. Safe to run again.
-- If the site's address changes, update it in the net.http_post line and run it again.

-- ───────────────────────── reminders ─────────────────────────
-- Phones that turned reminders on, and which events they saved. No names or accounts. Only the server can read these.
create table if not exists push_devices (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  event_ids uuid[] not null default array[]::uuid[],
  updated_at timestamptz not null default now()
);
create index if not exists push_devices_events_idx on push_devices using gin (event_ids);
create table if not exists push_sent (
  endpoint text not null references push_devices(endpoint) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  kind text not null,
  sent_at timestamptz not null default now(),
  primary key (endpoint, event_id, kind)
);
create table if not exists push_keys (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null
);
alter table push_devices enable row level security;
alter table push_sent enable row level security;
alter table push_keys enable row level security;

-- Every 5 minutes, ask the site to send any reminders that are due.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('eventgram-reminders', '*/5 * * * *',
  $$ select net.http_post(url := 'https://eventgram-eight.vercel.app/api/remind') $$);

-- ───────────────────────── club logins ─────────────────────────
-- A club login can change its own events and no one else's.
drop policy if exists "clubs edit events" on events;
create policy "clubs edit events" on events for update
  using (is_club(club_id)) with check (is_club(club_id));
