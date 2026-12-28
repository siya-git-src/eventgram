import { parse } from "node-html-parser";
import { usualCategory } from "@/lib/clubs";
import type { Category } from "@/lib/types";

/** One event as it appears on EventHub's dashboard (the page right after signing in). */
export type ListedEvent = {
  key: string; // what we store as eventhub_eid: the real eid, or a stand-in built from the name and date
  eid: string | null; // null for past events (no View button)
  title: string;
  openTo: string; // "VITian", "Non-VITian", "VITian/Non-VITian"
  date: string; // YYYY-MM-DD (first day)
  endDate: string | null; // last day, for events that run over several days
  venue: string;
  fee: number;
  team: string | null; // "1", "1-3"
};

export type EventDetail = {
  title: string | null;
  description: string;
  time: string | null; // HH:MM
  conductedBy: string | null;
};

const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim();

/** Is this the page with the event cards (i.e. the login worked)? */
export function looksLikeDashboard(html: string): boolean {
  return html.includes("card-body");
}

export function looksLikeLoginPage(html: string): boolean {
  return html.includes('name="validateVitian"') && !html.includes("card-body");
}

/** Every date in a piece of text, as YYYY-MM-DD. Understands 2026-12-05, 05-12-2026, 05/12/2026 and 05.12.2026. */
export function datesIn(text: string): string[] {
  const out: string[] = [];
  const re = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/g;
  for (const m of text.matchAll(re)) {
    const [y, mo, d] = m[1] ? [m[1], m[2], m[3]] : [m[6], m[5], m[4]];
    const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
    const t = new Date(iso + "T00:00:00Z");
    if (!isNaN(t.getTime()) && t.toISOString().slice(0, 10) === iso) out.push(iso);
  }
  return out;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** Reads every event card on EventHub's dashboard. `unreadable` lists cards whose date couldn't be read. */
export function parseDashboard(html: string): { events: ListedEvent[]; unreadable: string[] } {
  const root = parse(html, { comment: false });
  const events: ListedEvent[] = [];
  const unreadable: string[] = [];
  const seen = new Set<string>();
  for (const card of root.querySelectorAll(".card-body")) {
    const title = clean(card.querySelector("h3 span")?.text ?? card.querySelector("h3")?.text);
    if (!title) continue;
    const field: Record<string, string> = {};
    for (const icon of card.querySelectorAll("i")) {
      const cls = icon.getAttribute("class") ?? "";
      // VITian-only events use a different icon from open ones, so spot this field by what it says.
      const says = clean(icon.nextElementSibling?.text);
      if (/^(non-)?vitian(\s*\/\s*(non-)?vitian)?$/i.test(says)) { field["people-carry-box"] = says; continue; }
      const m = cls.match(/fa-(people-carry-box|people-group|users|calendar-days|calendar-day|calendar|map-location-dot|location-dot|map-marker-alt|indian-rupee-sign|rupee-sign|street-view|user-group)/);
      if (!m) continue;
      const key = ({ "people-group": "people-carry-box", users: "people-carry-box", "calendar-day": "calendar-days", calendar: "calendar-days",
        "location-dot": "map-location-dot", "map-marker-alt": "map-location-dot", "rupee-sign": "indian-rupee-sign", "user-group": "street-view" } as Record<string, string>)[m[1]] ?? m[1];
      if (field[key]) continue;
      const next = icon.nextElementSibling;
      const text = next ? clean(next.text) : clean(icon.parentNode?.text);
      if (text) field[key] = text;
    }
    // The date might sit next to the calendar icon, or anywhere else in the card.
    const dates = [...new Set([...datesIn(field["calendar-days"] ?? ""), ...(field["calendar-days"] ? [] : datesIn(clean(card.text)))])].sort();
    if (!dates.length) { unreadable.push(title); continue; }
    const eid = card.querySelector('button[name="eid"]')?.getAttribute("value") ?? null;
    const date = dates[0];
    const key = eid ?? `t:${slug(title)}:${date}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const feeText = (field["indian-rupee-sign"] ?? "").replace(/[^\d]/g, "");
    events.push({
      key,
      eid,
      title,
      openTo: field["people-carry-box"] ?? "",
      date,
      endDate: dates.length > 1 && dates[dates.length - 1] !== date ? dates[dates.length - 1] : null,
      venue: cleanVenue(field["map-location-dot"] ?? ""),
      fee: feeText ? parseInt(feeText, 10) : 0,
      team: field["street-view"] || null,
    });
  }
  return { events, unreadable };
}

const LABELS = ["Event Name", "Event Description", "Participants", "Event Date", "Event Venue", "Event Time", "Conducted By", "Total Fees"];
/** Button text on EventHub's event page. It isn't part of any field, so a field ends when one of these starts. */
const BUTTON_TEXT = /^(back|register|(create|join|view|edit)\s+(a\s+|your\s+|my\s+)?team)\b[\s!.]*$/i;


/** The page EventHub shows when you press View on an event. */
export function parseDetail(html: string): EventDetail | null {
  if (!html.includes("Event Name")) return null;
  const root = parse(html, { comment: false });
  root.querySelectorAll("script,style,nav,header,footer,button").forEach((n) => n.remove());
  const lines = root.structuredText.split("\n").map((l) => l.trim()).filter(Boolean);
  const value = (label: string) => {
    let i = lines.indexOf(label);
    if (i < 0) {
      // Label and value on one line, e.g. "Event Time: 08:00"
      const inline = lines.find((l) => l.startsWith(label) && l.length > label.length);
      if (inline) return inline.slice(label.length).replace(/^\s*[:\-–]\s*/, "").trim() || null;
      i = lines.findIndex((l) => l.replace(/\s*:$/, "") === label);
      if (i < 0) return null;
    }
    const vals: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (LABELS.includes(l) || BUTTON_TEXT.test(l) || l.startsWith("©")) break;
      vals.push(l);
    }
    return vals.join("\n").trim() || null;
  };
  const time = value("Event Time");
  return {
    title: value("Event Name"),
    description: value("Event Description") ?? "",
    time: time && /^\d{1,2}:\d{2}/.test(time) ? time.slice(0, 5).padStart(5, "0") : null,
    conductedBy: cleanOrganiser(value("Conducted By")),
  };
}

/** "VITSOL\nCreate a team" → "VITSOL": the organiser is always one line, without any button text stuck to it. */
export function cleanOrganiser(v: string | null): string | null {
  const first = (v ?? "").split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return clean(first.replace(/\s+(create|join)\s+(a\s+|your\s+)?team\s*$/i, "")) || null;
}

/** "NETHAJI Auditorium (AB1-7th Floor) [Cap.- 310]" → "NETHAJI Auditorium (AB1-7th Floor)" */
export function cleanVenue(v: string): string {
  return clean(v.replace(/\[\s*Cap\.?[^\]]*\]/i, ""));
}

/** Only events VIT students can attend. */
export function openToVitians(openTo: string): boolean {
  return openTo.split("/").some((p) => p.trim().toLowerCase() === "vitian");
}

const has = (text: string, words: string) => new RegExp(`\\b(${words})\\b`).test(text);
const TECH_WORDS = "hack\\w*|code\\w*|coding|ai|ml|llm|dsa|ctf|machine learning|data|robot\\w*|ros|tech\\w*|design challenge|pitch\\w*|patent|startup|innovation|prompt|cyber\\w*|cloud|iot|blockchain|ethereum|web3|github|devops|software|programming|electronics?|quantum";

/**
 * Best guess at a category; clubs can change it on the club desk.
 * Goes by the event's name first, then who runs it, then its description.
 */
export function guessCategory(title: string, description = "", organiser: string | null = null): Category {
  const t = title.toLowerCase(), d = description.toLowerCase();
  if (has(t, "conference|conclave|seminar|symposium|colloquium|workshops?|training|value added|vac\\d*|courses?|bootcamp|certification|fdp|sttp|faculty development|poster presentation|proficiency|guest lecture")) return "workshop";
  if (has(t, "sports?|cricket|football|basketball|volleyball|badminton|chess|athletics|marathon|kabaddi|futsal|throwball")) return "sports";
  if (has(t, "fest|festival|carnival|utsav|pro-?show")) return "fest";
  if (has(t, "game night|nss|blood|donation|awareness|wellness|mind balance|yoga|meditation")) return "social";
  if (has(t, "dance|music|rangoli|deepotsav|diwali|ramkatha|katha|chhath?|chhat|puja|drama|arts?|film|poetry|cultural|garba|mun|debate|open mic|painting")) return "cultural";
  if (has(t, TECH_WORDS)) return "tech";
  const usual = usualCategory(organiser);
  if (usual) return usual;
  if (has(d, "hackathon|coding|programming")) return "tech";
  if (has(d, "conference|seminar|workshop|value added|course|training|programme|program")) return "workshop";
  if (has(d, "tournament|cricket|football")) return "sports";
  if (has(d, "cultural|dance|music|treasure hunt")) return "cultural";
  if (has(d, TECH_WORDS)) return "tech";
  return "other";
}
