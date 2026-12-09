const MINUTES_PER_DAY = 24 * 60;

/** Formats a `Date` as a UTC `YYYY-MM-DD` string. */
export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Formats a Date in a specific `Date.getTimezoneOffset()` offset (UTC - local, in minutes). */
export function toIsoDateInOffset(date: Date, tzOffsetMinutes = 0): string {
  return new Date(date.getTime() - tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

/** Returns true when `isoDate` precedes today in the given timezone offset. */
export function isPastDate(isoDate: string, now: Date, tzOffsetMinutes = 0): boolean {
  return isoDate < toIsoDateInOffset(now, tzOffsetMinutes);
}

/** Shifts an ISO `YYYY-MM-DD` date by a signed whole number of UTC days. */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

/** Returns the later of two ISO `YYYY-MM-DD` date strings. */
export function maxDate(a: string, b: string): string {
  return a > b ? a : b;
}

/** Converts an `HH:MM` 24-hour string into minutes since midnight. */
export function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Formats minutes since midnight into a clamped `HH:MM` 24-hour string. */
export function fromMinutes(total: number): string {
  const clamped = Math.min(Math.max(Math.round(total), 0), MINUTES_PER_DAY - 1);
  const hours = String(Math.floor(clamped / 60)).padStart(2, '0');
  const minutes = String(clamped % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
}
