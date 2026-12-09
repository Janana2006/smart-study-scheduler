import type { CalendarItem, DailyWorkload } from '../../types/calendar';
import { CATEGORY_STYLE } from './categories';
import { StatusPill } from './DailyWorkloadSummary';

export function monthGrid(anchor: string): string[] {
  const d = new Date(`${anchor.slice(0, 7)}-01T12:00:00Z`);
  const start = new Date(d);
  start.setUTCDate(1 - ((d.getUTCDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => {
    const x = new Date(start);
    x.setUTCDate(start.getUTCDate() + i);
    return x.toISOString().slice(0, 10);
  });
}

export function MonthlyCalendar({ anchor, events, workload, today, onOpenDay }: {
  anchor: string; events: CalendarItem[]; workload: DailyWorkload[]; today: string; onOpenDay: (date: string) => void;
}) {
  const month = anchor.slice(0, 7);
  return (
    <div className="rounded-3xl border border-indigo-100 bg-gradient-to-br from-white to-indigo-50/60 p-3 shadow-lg shadow-indigo-100/60">
      <div data-testid="month-grid" className="grid grid-cols-7 gap-1.5">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => (
          <div key={d} className={`py-1 text-center text-[11px] font-bold uppercase tracking-widest ${i > 4 ? 'text-fuchsia-400' : 'text-indigo-400'}`}>{d}</div>
        ))}
        {monthGrid(anchor).map((date, i) => {
          const dayEvents = events.filter((e) => e.date === date && e.status !== 'Rescheduled');
          const w = workload.find((x) => x.date === date);
          const inMonth = date.startsWith(month);
          const isToday = date === today;
          const pct = w ? Math.min(100, w.workload_percentage) : 0;
          return (
            <button key={date} onClick={() => onOpenDay(date)} aria-label={`Open ${date}`} data-testid={`month-day-${date}`}
              className={`group flex min-h-28 flex-col rounded-2xl border p-1.5 text-left align-top transition hover:-translate-y-0.5 hover:shadow-md ${
                isToday ? 'border-indigo-400 bg-white ring-2 ring-indigo-300' : i % 7 > 4 ? 'border-violet-100 bg-violet-50/60' : 'border-slate-100 bg-white'
              } ${inMonth ? '' : 'opacity-40'}`}>
              <span className="flex items-center justify-between">
                <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-bold ${isToday ? 'bg-gradient-to-br from-indigo-600 to-fuchsia-500 text-white shadow' : 'text-slate-700'}`}>{Number(date.slice(8))}</span>
                {w && w.daily_planned_minutes > 0 && <StatusPill status={w.daily_status} />}
              </span>
              <span className="mt-1 flex flex-1 flex-col gap-0.5">
                {dayEvents.slice(0, 3).map((e) => (
                  <span key={e.id} title={e.title} className="flex items-center gap-1 truncate rounded-md bg-slate-50 px-1 py-px text-[10px] font-medium text-slate-700">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_STYLE[e.category]?.swatch}`} />
                    <span className="truncate">{e.title}</span>
                  </span>
                ))}
                {dayEvents.length > 3 && <span className="px-1 text-[10px] font-semibold text-indigo-500">+{dayEvents.length - 3} more</span>}
              </span>
              {pct > 0 && (
                <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-slate-100">
                  <span className={`block h-full rounded-full ${w?.is_overloaded ? 'bg-red-500' : 'bg-gradient-to-r from-indigo-400 to-fuchsia-400'}`} style={{ width: `${pct}%` }} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}