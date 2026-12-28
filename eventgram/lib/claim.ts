import "server-only";
import { officialClub } from "@/lib/clubs";
import { createAdminClient } from "@/lib/supabase/admin";

type ClubNames = { id: string; name: string; eventhub_names: string[] };

/** Is this EventHub organiser this club? Ignores capitals, "club", brackets and known spelling differences. */
export function isClubsEvent(club: Pick<ClubNames, "name" | "eventhub_names">, organiser: string | null | undefined): boolean {
  if (!organiser?.trim()) return false;
  const o = officialClub(organiser).toLowerCase();
  return [club.name, ...club.eventhub_names].some((n) => n.trim() !== "" && officialClub(n).toLowerCase() === o);
}

/** Puts a club's own EventHub events under its login, so it sees them straight away and nobody else can edit them. */
export async function claimEvents(club: ClubNames): Promise<void> {
  const admin = createAdminClient();
  const { data } = await admin.from("events").select("id,eh_conducted_by").eq("source", "eventhub").is("club_id", null).not("eh_conducted_by", "is", null).limit(1000);
  const ids = (data ?? []).filter((e) => isClubsEvent(club, e.eh_conducted_by as string)).map((e) => e.id as string);
  if (ids.length) await admin.from("events").update({ club_id: club.id }).in("id", ids).is("club_id", null);
}
