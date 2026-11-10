// Unit-week arithmetic in the unit's IANA timezone. Pure: callers pass every instant in.
// A unit week runs from local Monday 00:00 to the next local Monday 00:00, so DST changes
// don't shift week boundaries (SDD §9.2).

const DAY_MS = 86_400_000;
const fmtCache = new Map<string, Intl.DateTimeFormat>();

function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    fmtCache.set(tz, f);
  }
  return f;
}

type LocalParts = { y: number; m: number; d: number; h: number; mi: number; s: number };

function localParts(instantMs: number, tz: string): LocalParts {
  const parts = fmt(tz).formatToParts(new Date(instantMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), mi: get('minute'), s: get('second') };
}

/** Days since 1970-01-01 of the local calendar date. */
function localDayIndex(instantMs: number, tz: string): number {
  const p = localParts(instantMs, tz);
  return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / DAY_MS);
}

/** Week number with Monday as day 0. 1970-01-01 was a Thursday (day index 0). */
export function weekKey(instantMs: number, tz: string): number {
  return Math.floor((localDayIndex(instantMs, tz) + 3) / 7);
}

/** UTC instant of local midnight on the given local day index. */
function localMidnightInstant(dayIndex: number, tz: string): number {
  // Start from UTC midnight of that date and correct by the zone offset, twice for DST edges.
  let guess = dayIndex * DAY_MS;
  for (let i = 0; i < 3; i++) {
    const p = localParts(guess, tz);
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
    const offset = asUtc - guess; // local minus UTC
    const next = dayIndex * DAY_MS - offset;
    if (next === guess) break;
    guess = next;
  }
  return guess;
}

/** UTC instant when the given unit week starts (local Monday 00:00). */
export function weekStartInstant(key: number, tz: string): number {
  return localMidnightInstant(key * 7 - 3, tz);
}

export function parseInstant(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`Invalid timestamp: ${iso}`);
  return ms;
}

export const DAYS = (n: number) => n * DAY_MS;
