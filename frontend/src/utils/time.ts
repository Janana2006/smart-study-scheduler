export type ClockFormat = '12h' | '24h';

export interface ZonedParts {
  date: string; // YYYY-MM-DD in the zone
  hour: number;
  minute: number;
  second: number;
}

export const browserTimezone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** Wall-clock parts of an instant in a timezone (falls back to the browser zone for an invalid name). */
export function zonedParts(instant: Date, timezone: string): ZonedParts {
  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch {
    fmt = new Intl.DateTimeFormat('en-CA', {
      hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  }
  const p = Object.fromEntries(fmt.formatToParts(instant).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    second: Number(p.second),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':');
  return Number(h) * 60 + Number(m ?? 0);
}

export function fromMinutes(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Clock text with seconds: 24h "19:05:09" or 12h "7:05:09 PM". */
export function formatClock(parts: ZonedParts, format: ClockFormat): string {
  if (format === '24h') return `${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;
  const h = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  return `${h}:${pad(parts.minute)}:${pad(parts.second)} ${parts.hour < 12 ? 'AM' : 'PM'}`;
}

/** "HH:mm" -> display text in the chosen format ("24:00" stays "24:00" in 24h, "12:00 AM" in 12h). */
export function formatHM(hhmm: string, format: ClockFormat): string {
  if (format === '24h') return hhmm;
  const total = toMinutes(hhmm);
  const h24 = Math.floor(total / 60) % 24;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h}:${pad(total % 60)} ${h24 < 12 ? 'AM' : 'PM'}`;
}

/** Compact clock for the navbar: "14:32 • Sat 5 Dec". */
export function formatCompact(parts: ZonedParts, format: ClockFormat): string {
  const time = format === '24h' ? `${pad(parts.hour)}:${pad(parts.minute)}` : formatClock({ ...parts, second: 0 }, '12h').replace(':00 ', ' ');
  const d = new Date(`${parts.date}T12:00:00Z`);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
  return `${time} • ${day}`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Tuesday 8 December 2026" (same wording in every browser locale). */
export function formatLongDateParts(parts: ZonedParts): string {
  const d = new Date(`${parts.date}T12:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "2h 05m 09s" / "12m 03s" / "45s" */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${pad(m)}m ${pad(sec)}s`;
  if (m > 0) return `${m}m ${pad(sec)}s`;
  return `${sec}s`;
}

export function inSleep(minute: number, sleep: { start: string; end: string }): boolean {
  const s = toMinutes(sleep.start);
  const e = toMinutes(sleep.end);
  if (s === e) return false;
  return s < e ? minute >= s && minute < e : minute >= s || minute < e;
}

export interface NowItem {
  id: string; title: string; event_type: string; is_fixed: boolean; status: string; start_at: string; end_at: string; is_work: boolean;
}

export type NowStatusKind = 'sleeping' | 'lecture' | 'fixed_event' | 'working' | 'break' | 'free';

export interface NowState {
  kind: NowStatusKind;
  label: string;
  current: NowItem | null;
  next: NowItem | null;
  secondsUntilNext: number | null;
}

const BREAK_MINUTES = 10;
const asMinutes = (stamp: string) => Date.parse(`${stamp.replace(' ', 'T')}:00Z`) / 60000;

/**
 * What the user is doing right now, from today's items. Recomputed locally every second, so the badge and
 * the countdown change the moment a lecture starts or ends without waiting for the next refresh.
 */
export function deriveNowState(items: NowItem[], parts: ZonedParts, sleep: { start: string; end: string }): NowState {
  const nowStamp = `${parts.date} ${pad(parts.hour)}:${pad(parts.minute)}`;
  const nowAbs = asMinutes(nowStamp);
  const nowMin = parts.hour * 60 + parts.minute;
  const live = items.filter((i) => !['Rescheduled', 'Missed', 'Skipped', 'Cancelled'].includes(i.status));
  const pending = live.filter((i) => i.status !== 'Completed');

  const current = pending
    .filter((i) => i.start_at <= nowStamp && i.end_at > nowStamp)
    .sort((a, b) => Number(!a.is_fixed) - Number(!b.is_fixed) || a.start_at.localeCompare(b.start_at))[0] ?? null;
  const next = pending.filter((i) => i.start_at > nowStamp).sort((a, b) => a.start_at.localeCompare(b.start_at))[0] ?? null;
  const secondsUntilNext = next ? Math.max(0, (asMinutes(next.start_at) - nowAbs) * 60 - parts.second) : null;

  if (inSleep(nowMin, sleep)) return { kind: 'sleeping', label: 'Sleeping', current, next, secondsUntilNext };
  if (current?.event_type === 'lecture') return { kind: 'lecture', label: `In lecture: ${current.title}`, current, next, secondsUntilNext };
  if (current?.is_fixed) return { kind: 'fixed_event', label: `Fixed event: ${current.title}`, current, next, secondsUntilNext };
  if (current) return { kind: 'working', label: `Working: ${current.title}`, current, next, secondsUntilNext };

  const justEnded = live.some((i) => i.is_work && i.end_at <= nowStamp && nowAbs - asMinutes(i.end_at) <= BREAK_MINUTES);
  const startsSoon = next?.is_work && secondsUntilNext !== null && secondsUntilNext <= BREAK_MINUTES * 60;
  if (justEnded || startsSoon) return { kind: 'break', label: 'Break', current, next, secondsUntilNext };

  return { kind: 'free', label: 'Free time', current, next, secondsUntilNext };
}
