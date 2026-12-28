/** An Indian mobile number typed any usual way → "+91 98765 43210". Null if it isn't one. */
export function tidyPhone(s: string): string | null {
  let d = s.replace(/[^0-9]/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9][0-9]{9}$/.test(d) && /^[+0-9 ()-]+$/.test(s.trim()) ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : null;
}

/** Link that starts a call. */
export function phoneLink(s: string): string | null {
  const p = tidyPhone(s);
  return p ? `tel:${p.replace(/ /g, "")}` : null;
}
