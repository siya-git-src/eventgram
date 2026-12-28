import "server-only";
import { createHash } from "node:crypto";
import { parse } from "node-html-parser";
import sharp from "sharp";
import type { EventHubSession } from "./client";

/** A poster found on an event's EventHub page, already shrunk for the feed. */
export type Poster = { data: Buffer; hash: string; area: number };

const MAX_CANDIDATES = 4;
const NOT_A_POSTER = /logo|profile|avatar|favicon|icon|loader|spinner|banner-bg/i;

/** Where the pictures on an event page are: normal images, background images, embedded files and links to image files. */
export function imageSources(html: string): string[] {
  const root = parse(html, { comment: false });
  root.querySelectorAll("nav,header,footer").forEach((n) => n.remove());
  const out: string[] = [];
  const add = (s: string | undefined | null) => {
    const v = (s ?? "").trim().replace(/&amp;/g, "&");
    if (v && !out.includes(v) && (v.startsWith("data:image/") || !NOT_A_POSTER.test(v))) out.push(v);
  };
  for (const el of root.querySelectorAll("img,[style],object,embed,a")) {
    const tag = el.tagName?.toLowerCase();
    if (tag === "img") {
      if (NOT_A_POSTER.test(`${el.getAttribute("alt") ?? ""} ${el.getAttribute("class") ?? ""}`)) continue;
      add(el.getAttribute("src")); add(el.getAttribute("data-src"));
    }
    if (tag === "object") add(el.getAttribute("data"));
    if (tag === "embed") add(el.getAttribute("src"));
    if (tag === "a" && /\.(jpe?g|png|webp)(\?|$)/i.test(el.getAttribute("href") ?? "")) add(el.getAttribute("href"));
    const bg = (el.getAttribute("style") ?? "").match(/url\(\s*(?:&quot;|["'])?(.*?)(?:&quot;|["'])?\s*\)/i);
    if (bg) add(bg[1]);
  }
  // Pictures built into the page come first, then anything that calls itself a poster.
  const rank = (s: string) => (s.startsWith("data:") ? 0 : /poster|brochure|event/i.test(s.split("/").pop() ?? "") ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}

/** Checks it really is a poster-sized picture and makes a light JPEG copy. */
export async function shrink(raw: Buffer): Promise<Poster | null> {
  try {
    const { width = 0, height = 0 } = await sharp(raw, { limitInputPixels: 80_000_000 }).metadata();
    if (Math.min(width, height) < 200 || width / height > 3 || height / width > 3) return null; // icons, logos, strips
    const data = await sharp(raw, { limitInputPixels: 80_000_000 }).rotate().resize({ width: 900, height: 1300, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
    return { data, hash: createHash("sha1").update(data).digest("hex").slice(0, 12), area: width * height };
  } catch {
    return null; // not a picture
  }
}

/** Every possible poster on one event page. */
export async function postersOn(html: string, hub: EventHubSession): Promise<Poster[]> {
  const raws: Buffer[] = [];
  for (const src of imageSources(html).slice(0, MAX_CANDIDATES)) {
    try {
      const m = src.match(/^data:image\/[\w.+-]+;base64,([\s\S]+)$/i);
      const raw = m ? Buffer.from(m[1], "base64") : src.startsWith("data:") ? null : await hub.image(src);
      if (raw?.length) raws.push(raw);
    } catch { /* that picture didn't load; try the next */ }
  }
  return (await Promise.all(raws.map(shrink))).filter((p): p is Poster => !!p);
}

/**
 * One poster per event: the biggest picture on its page.
 * A picture that shows up on several events is EventHub's own decoration, not a poster.
 */
export function pickPosters(found: Map<string, Poster[]>, decoration: Set<string> = new Set()): Map<string, Poster> {
  const uses = new Map<string, number>();
  for (const list of found.values()) for (const h of new Set(list.map((p) => p.hash))) uses.set(h, (uses.get(h) ?? 0) + 1);
  const out = new Map<string, Poster>();
  for (const [key, list] of found) {
    const best = list.filter((p) => !decoration.has(p.hash) && (uses.get(p.hash) ?? 0) < 4).sort((a, b) => b.area - a.area)[0];
    if (best) out.set(key, best);
  }
  return out;
}

/** For the sync message when no posters turn up: what pictures the page had, without their contents. */
export function describeSources(html: string): string {
  const all = parse(html, { comment: false }).querySelectorAll("img,object,embed,iframe,canvas")
    .map((n) => `${n.tagName?.toLowerCase()}:${(n.getAttribute("src") ?? n.getAttribute("data") ?? "").split("?")[0].slice(0, 50)}`);
  return [...new Set(all)].slice(0, 8).join(", ") || "no pictures at all";
}
