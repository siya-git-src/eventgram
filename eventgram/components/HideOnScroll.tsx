"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Scrolling down marks the page so phones can slide the header, filters and bottom bar away; scrolling up brings them back.
 * The sliding itself is in globals.css, for phone widths only.
 */
export default function HideOnScroll() {
  const path = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    const show = () => root.removeAttribute("data-bars");
    show();
    let last = window.scrollY, moved = 0, focusedAt = 0;

    function onScroll() {
      // Keep inside the page, so the bounce at the top and bottom on iPhones isn't read as a change of direction.
      const y = Math.min(Math.max(window.scrollY, 0), root.scrollHeight - window.innerHeight);
      const step = y - last;
      last = y;
      if (y < 80) { moved = 0; return show(); }
      moved = Math.sign(step) === Math.sign(moved) ? moved + step : step;
      if (moved < -8) show();
      else if (moved > 12 && Date.now() - focusedAt > 700) {
        root.setAttribute("data-bars", "hidden");
        const el = document.activeElement;
        if (el instanceof HTMLInputElement && el.closest(".top")) el.blur(); // puts the keyboard away too
      }
    }
    // Moving into the header with a keyboard, or tapping search, always shows it.
    function onFocus(e: FocusEvent) {
      if (e.target instanceof Element && e.target.closest(".top, .brandbar, .nav")) { focusedAt = Date.now(); show(); }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("focusin", onFocus);
    return () => { window.removeEventListener("scroll", onScroll); document.removeEventListener("focusin", onFocus); show(); };
  }, [path]);
  return null;
}
