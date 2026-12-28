import type { Category } from "@/lib/types";

/**
 * Every club and chapter on VIT Chennai's official list (special teams left out on purpose):
 * https://chennai.vit.ac.in/campus-category/clubs/  · copied 28 Dec 2026
 * To add a club, put its name in the right group. Order doesn't matter; lists are sorted when shown.
 */
const TECHNICAL = [
  "Designers Club", "PlaceXP", "VIT Finance and Management Club", "Google Developer Groups on Campus", "Dream Merchants",
  "Entrepreneurship Cell (E-Cell)", "Internet of Things Community (IoThinC)", "Linux Club", "Robotics Club", "Game Development Club",
  "Aerospace Club", "Android Club", "Autonomous Unmanned Vehicle Club", "AutoVIT", "Business Innovation Community (BIC)", "CAD Club",
  "Civitek", "Cloud Computing Club", "Code Y-Gen", "Data Science Club", "Humanoid Club", "Microsoft Innovation Club",
  "Open Source Programming Club", "Tech Researchers Club (TRC)", "The Hack Club", "Zero Bugs Club", "Mathematics Club", "Nexus",
  "Newton School Coding Club", "Animation Club", "Virtual Reality Club", "Prodinno", "Artificial Intelligence Club", "iSpace", "180DC",
  "Havoltz", "AWS Cloud Club", "Agrhi Innovators Club", "Bionary Club", "Tech Research Club", "The Quantumplators (QNTP)", "The Fable Club",
  // chapters
  "Energy and Fuel User's Association (ENFUSE)", "Indian Concrete Institute Student Chapter",
  "Indian Association of Energy Management Professionals (IAEMP) Student Chapter", "Society of Automotive Engineers (SAE)",
  "SEDS Antariksh Chapter", "Optical Society of America", "CYSCOM", "SPIE Student Chapter",
  "Institute of Electrical & Electronics Engineers (IEEE)", "IEEE Computer Society (IEEE-CS)", "IEEE Power and Energy Society (IEEE-PES)",
  "IEEE Robotics & Automation Society (IEEE-RAS)", "IEEE Signal Processing Society (IEEE-SPS)", "IEEE Women in Engineering (IEEE-WIE)",
  "IEEE Photonics Society", "Integrated Circuits & System Design (ICSD)", "IEEE Engineering in Medicine and Biology", "ACM Student Chapter",
  "CITTAA Student Chapter", "DAO Community", "CodeChef - VIT Chennai",
  "The Indian Society of Heating, Refrigerating and Air Conditioning Engineers (ISHRAE)", "The Institution of Engineers (India)",
  "IEEE EDS", "IEEE MTTS", "IEEE Solid State Circuits Society", "IEEE Vehicular Technology Society (VTS)", "ACM-W",
];
const RECREATIONAL = [
  "Voice-It VIT Chennai's Radio", "Dance Club", "Dramatics Club", "Fine Arts Club (TFAC)", "Culture It", "Music Club", "Quiz Club",
  "The Comedy Club", "The Photography Club", "VITC Film Society", "Events Managers Club", "Fraternity of Young Innovators (FYI)",
  "Pop Culture Club", "Short Film Club", "Socrates", "Culinary Club", "Fitness Club", "Sports Club", "Trekking Club", "Girl Up", "Delish Club",
  "VITsion Film Makers Club", "Seraphic", "Anime Realm", "Fraternity of Leaders", "Toastmasters International",
];
const SOCIAL = [
  "VITC Debate Society", "Health Club", "Yoga Club", "National Service Scheme (NSS)", "Nature Lovers Club", "Red Ribbon Club", "Rotaract Club",
  "Uddeshya", "Youth Red Cross (YRC)", "Biosphere Club", "Enactus VIT Chennai", "The White Helmets", "VITeach", "Woman Development Cell", "YUVA",
  "Environment & Energy Protection Club (E2PC)", "Sahayatha", "Athenaeum", "VITSOL Debate Society", "CSED (VNEST)",
];
const LITERARY = [
  "Bengali Literary Society", "English Literary Association", "Gujarati Literary Association", "Hindi Literary Association",
  "Kannada Literary Association", "Malayalam Literary Association", "Marathi Literary Association", "Arignar Anna Tamil Mandram",
  "Telugu Literary Association", "Odia Literary Association - Kalinga Jyoti", "Mharo Rajasthan", "Sangam Club (Uttar Pradesh)",
  "Magadh Mithila Club", "Wakhra Punjab", "Namami Assam", "Haryana Hood Club", "Madhyamilan Club",
];

export const ALL_CLUBS: string[] = [...TECHNICAL, ...RECREATIONAL, ...SOCIAL, ...LITERARY].sort((a, b) =>
  a.replace(/^The /, "").localeCompare(b.replace(/^The /, "")));

/** Spellings EventHub uses that differ from the official list. */
const ALIASES: Record<string, string> = {
  "Automonous Unmanned Vehicle Club": "Autonomous Unmanned Vehicle Club",
  "Event Managers Club": "Events Managers Club",
  "Mahath Mithila Club": "Magadh Mithila Club",
  "Odia Literary Association": "Odia Literary Association - Kalinga Jyoti",
  "ACM Women Chapter": "ACM-W",
  "Microsoft Innovations Club": "Microsoft Innovation Club",
  "Google Developer Student Clubs": "Google Developer Groups on Campus",
  "Google Developer Student Club": "Google Developer Groups on Campus",
  "Google Developer Groups": "Google Developer Groups on Campus",
};

/** Same club, however it's typed: ignores capitals, punctuation, brackets and words like "the", "club" and "student chapter". */
const key = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/&/g, " and ")
  .replace(/\b(the|club|clubs|student|chapter|vit|chennai)\b/g, " ").replace(/[^a-z0-9]+/g, "");

const BY_KEY = new Map<string, string>(ALL_CLUBS.map((n) => [key(n), n]));
for (const [from, to] of Object.entries(ALIASES)) BY_KEY.set(key(from), to);

/** The official name for a club, or the name as it came if it isn't on the list (schools like SCOPE, for example). */
export function officialClub(name: string): string {
  return BY_KEY.get(key(name)) ?? name.trim();
}

const SPORTY = new Set(["Sports Club", "Fitness Club", "Trekking Club"]);
const kinds = new Map<string, Category>([
  ...TECHNICAL.map((n) => [n, "tech"] as const), ...RECREATIONAL.map((n) => [n, SPORTY.has(n) ? "sports" : "cultural"] as const),
  ...SOCIAL.map((n) => [n, "social"] as const), ...LITERARY.map((n) => [n, "cultural"] as const),
]);

/** The kind of event a club usually runs, from VIT's own grouping. Null for schools and names not on the list. */
export function usualCategory(name: string | null | undefined): Category | null {
  return name ? kinds.get(officialClub(name)) ?? null : null;
}
