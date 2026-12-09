import type { ClockFormat } from '../../utils/time';

export type CalendarView = 'week' | 'month' | 'day';

const glass = 'rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-white/25 disabled:opacity-60';

export function CalendarToolbar({
  view, label, onView, onPrev, onNext, onToday, onAdd, onRebalance, rebalancing, format, onFormat,
}: {
  view: CalendarView; label: string; onView: (v: CalendarView) => void; onPrev: () => void; onNext: () => void; onToday: () => void;
  onAdd: (kind: 'fixed' | 'lecture' | 'work') => void; onRebalance: () => void; rebalancing?: boolean;
  format?: ClockFormat; onFormat?: (f: ClockFormat) => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 p-4 text-white shadow-lg shadow-indigo-200 sm:p-5">
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-fuchsia-300/20 blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button onClick={onPrev} aria-label="Previous" className="grid h-9 w-9 place-items-center rounded-full bg-white/15 text-lg ring-1 ring-white/30 transition hover:bg-white/25">‹</button>
          <button onClick={onNext} aria-label="Next" className="grid h-9 w-9 place-items-center rounded-full bg-white/15 text-lg ring-1 ring-white/30 transition hover:bg-white/25">›</button>
          <h1 className="ml-2 text-2xl font-extrabold tracking-tight" aria-live="polite">{label}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={onToday} className={glass}>Today</button>
          <div role="group" aria-label="Calendar view" className="inline-flex rounded-full bg-black/15 p-1 ring-1 ring-white/20">
            {(['day', 'week', 'month'] as CalendarView[]).map((v) => (
              <button key={v} aria-pressed={view === v} onClick={() => onView(v)}
                className={`rounded-full px-3.5 py-1 text-sm font-semibold capitalize transition ${view === v ? 'bg-white text-indigo-700 shadow' : 'text-white/90 hover:bg-white/15'}`}>{v}</button>
            ))}
          </div>
          {format && onFormat && (
            <button onClick={() => onFormat(format === '24h' ? '12h' : '24h')} className={glass} aria-label="Toggle 12 or 24 hour clock">{format === '24h' ? '24h' : '12h'}</button>
          )}
        </div>
      </div>
      <div className="relative mt-4 flex flex-wrap items-center gap-2">
        <button onClick={onRebalance} disabled={rebalancing} className={glass}>{rebalancing ? 'Balancing…' : 'Rebalance'}</button>
        <button onClick={() => onAdd('lecture')} className={glass}>Add lecture</button>
        <button onClick={() => onAdd('fixed')} className={glass}>Add fixed event</button>
        <button onClick={() => onAdd('work')} className="rounded-full bg-white px-4 py-1.5 text-sm font-bold text-indigo-700 shadow-md transition hover:scale-[1.03] hover:shadow-lg">＋ Add work task</button>
      </div>
    </div>
  );
}