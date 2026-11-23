/** Status bar clock: the visitor's local time as `HH:MM` (24 h, zero-padded). */
export function formatClock(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Milliseconds until the next minute starts, so the clock ticks on the minute. */
export function msToNextMinute(date: Date): number {
  return 60_000 - (date.getSeconds() * 1000 + date.getMilliseconds());
}
