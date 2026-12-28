"use client";

import { useEffect, useRef } from "react";

/** A poster picture. Wide, brochure-style posters are cropped from the left on cards, because the title is usually there. */
export default function PosterImg({ src, alt }: { src: string; alt: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const place = () => {
    const i = ref.current;
    if (i?.naturalHeight && i.naturalWidth / i.naturalHeight > 1.2) i.dataset.wide = "";
  };
  useEffect(place, []); // already loaded before the page became interactive
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} className="posterfg" src={src} alt={alt} loading="lazy" onLoad={place} />;
}
