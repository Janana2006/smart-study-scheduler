import { formatClock, formatLongDateParts, type ClockFormat, type ZonedParts } from '../../utils/time';

/** Large live clock. Digits are tabular so the layout never shifts when a second changes. */
export function LiveClock({ parts, format, timezone }: { parts: ZonedParts; format: ClockFormat; timezone: string }) {
  return (
    <div>
      <time data-testid="live-clock-time" dateTime={`${parts.date}T${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`}
        className="block min-w-[9ch] text-4xl font-bold tabular-nums tracking-tight text-slate-900 sm:text-5xl">
        {formatClock(parts, format)}
      </time>
      <p data-testid="live-clock-date" className="mt-1 text-sm font-medium text-slate-700">{formatLongDateParts(parts)}</p>
      <p data-testid="live-clock-zone" className="text-xs text-slate-500">{timezone}</p>
    </div>
  );
}
