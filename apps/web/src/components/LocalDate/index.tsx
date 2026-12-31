"use client";
import { useSyncExternalStore } from "react";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
const never = () => () => {};

/** False on the server and during the first render, so both agree. */
export const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);

// "en-GB" gives "31 Dec 2026" and "14:20", as DESIGN.md 3.4 asks.
export const formatDate = (iso: string, zone?: string) => new Intl.DateTimeFormat("en-GB", { ...DAY, timeZone: zone }).format(new Date(iso));

/** The time alone, with the day added when it is not today. */
export function formatMoment(iso: string): string {
  const date = new Date(iso);
  const sameDay = date.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat("en-GB", sameDay ? TIME : { ...DAY, ...TIME }).format(date);
}

export const formatSize = (bytes: number) => {
  const mb = bytes / 1024 / 1024;
  return mb < 0.1
    ? new Intl.NumberFormat("en", { style: "unit", unit: "kilobyte", unitDisplay: "short", maximumFractionDigits: 0 }).format(Math.max(1, bytes / 1024))
    : new Intl.NumberFormat("en", { style: "unit", unit: "megabyte", unitDisplay: "short", maximumFractionDigits: 1 }).format(mb);
};

/** DAT-04: stored in UTC, shown in the reader's time zone once the page runs. */
export function LocalDate({ iso, time = false }: { iso: string; time?: boolean }) {
  const local = useInBrowser();
  const text = time
    ? new Intl.DateTimeFormat("en-GB", { ...DAY, ...TIME, timeZone: local ? undefined : "UTC" }).format(new Date(iso))
    : formatDate(iso, local ? undefined : "UTC");
  return <time dateTime={iso}>{text}</time>;
}
