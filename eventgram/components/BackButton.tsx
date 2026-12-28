"use client";

import { usePathname, useRouter } from "next/navigation";

/** Back arrow in the header. Hidden on the feed; goes to the feed when there's nowhere to go back to. */
export default function BackButton() {
  const router = useRouter();
  const path = usePathname();
  if (path === "/") return null;
  function back() {
    const fromHere = document.referrer && new URL(document.referrer).origin === location.origin;
    if (fromHere && history.length > 1) router.back();
    else router.push("/");
  }
  return (
    <button type="button" className="backbtn press" onClick={back} aria-label="Go back">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
