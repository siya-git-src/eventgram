"use client";

/** Saved events live on the student's own phone, so nobody needs an account. */
export const SAVED_KEY = "eg-saved";
export const SAVED_EVT = "eg-saved-change";

export function readSaved(): string[] {
  try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"); } catch { return []; }
}
