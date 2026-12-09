import { formatClock, formatLongDateParts, type ClockFormat, type ZonedParts } from '../../utils/time';

const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');

/** First name with a capital: "janana sathsidu jayasuriya" -> "Janana". */
export function firstName(name?: string | null): string {
  const first = (name ?? '').trim().split(/\s+/)[0] ?? '';
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : '';
}

/** Greeting, today's date, the time and the timezone. A read-only card: no buttons. */
export function DashboardHeader({ name, parts, timezone, format }: { name?: string | null; parts: ZonedParts; timezone: string; format: ClockFormat }) {
  const who = firstName(name);
  const longDate = formatLongDateParts(parts).replace(/^(\w+) /, '$1, ');

  return (
    <header data-testid="dashboard-header" className="rounded-3xl border-l-8 border-indigo-500 bg-white p-5 shadow-sm ring-1 ring-slate-100 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">{greeting(parts.hour)}{who ? `, ${who}` : ''}</h1>
          <p className="mt-1 text-slate-600">Here is your study and project progress for today.</p>
        </div>
        <div className="text-left sm:text-right">
          <p data-testid="header-date" className="font-semibold text-slate-800">{longDate}</p>
          <p data-testid="header-time" className="text-2xl font-bold tabular-nums text-indigo-700">{formatClock(parts, format)}</p>
          <p data-testid="header-timezone" className="text-sm text-slate-500">{timezone}</p>
        </div>
      </div>
    </header>
  );
}
