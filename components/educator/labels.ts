// Ticket E5. Display helpers for the educator early warning pages. Pure: no clock, no data access.
import type { SignalState, WarningLevel } from '@/lib/warning/types';
import type { StateIconName } from '@/components/ui/StateIcon';

export const LEVEL_LABEL: Readonly<Record<WarningLevel, string>> = { alert: 'Alert', watch: 'Watch', none: 'None' };
export const LEVEL_ICON: Readonly<Record<WarningLevel, StateIconName>> = { alert: 'alert', watch: 'watch', none: 'none' };

export const SIGNAL_STATE_LABEL: Readonly<Record<SignalState, string>> = {
  fires: 'Above threshold',
  quiet: 'Not above threshold',
  insufficient_baseline: 'Not enough baseline weeks',
  unavailable: 'Feed missing or stale',
};

/** 06a §7.3, exact text. E6 restored it (KNOWN_ISSUES K11 closed). */
export const REVIEW_EVIDENCE = 'Review evidence and draft huddle';
export const NO_APPLICABLE_KEY = 'Not shown: no approved scoring key applies to this unit.';

/** K12. Shown above the named cues on the evidence page. */
export const CUE_NAMES_NOTE = 'Cue names come from the scoring key. Not clinically reviewed.';
/** K12. After "Depends on: [parent cue]." Proved by tests/unit/warning.test.ts (a blocked cue counts as a miss). */
export const BLOCKED_COUNTS_AS_MISS = 'For results included in this warning, a blocked cue counts as a miss.';

/** A stored instant in the unit's own time zone, e.g. "Thu, Nov 19, 2026, 6:00 PM PST". */
export function formatInstant(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}

export function formatDay(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(
    new Date(iso),
  );
}

/** REQ-FUNC-125: the UI labels the fixed evaluation date. */
export function asOfLabel(asOf: string, timezone: string, isDemoDate: boolean): string {
  const when = formatInstant(asOf, timezone);
  return isDemoDate ? `Demo date: fixed at ${when}. This view does not change with today's date.` : `Evaluated at ${when}.`;
}

/** "about 75%" for a rounded value; the bands "under 5%" and "over 95%" stand alone (REQ-FUNC-088). */
export const aboutPercent = (p: string): string => (/^\d/.test(p) ? `about ${p}` : p);

/** Stored figures shown as they are, to at most three decimals. */
export const num = (n: number): string => String(Math.round(n * 1000) / 1000);
