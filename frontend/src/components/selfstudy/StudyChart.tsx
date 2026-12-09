import type { SelfStudyDay } from '../../types/selfStudyProgress';
import { formatDate, formatMinutes } from '../../utils/format';

/** Study time per day: a light bar for what was planned, a teal bar for what was completed. */
export function StudyChart({ title, days, today }: { title: string; days: SelfStudyDay[]; today: string }) {
  const max = Math.max(60, ...days.map((d) => Math.max(d.planned_minutes, d.completed_minutes)));
  const totalDone = days.reduce((n, d) => n + d.completed_minutes, 0);
  const totalPlanned = days.reduce((n, d) => n + d.planned_minutes, 0);

  return (
    <section aria-label={title} data-testid="study-chart" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500">{formatMinutes(totalDone)} done of {formatMinutes(totalPlanned)} planned</p>
      </div>
      <ol className="mt-3 flex h-32 items-end gap-1.5">
        {days.map((d) => (
          <li key={d.date} data-testid={`day-${d.date}`} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
            title={`${formatDate(d.date, { weekday: 'long', day: 'numeric', month: 'short' })}: ${formatMinutes(d.completed_minutes)} done of ${formatMinutes(d.planned_minutes)} planned`}>
            <div className="relative flex w-full flex-1 items-end justify-center gap-0.5">
              <div className="w-1/2 max-w-4 rounded-t bg-teal-100" style={{ height: `${(d.planned_minutes / max) * 100}%` }} />
              <div className="w-1/2 max-w-4 rounded-t bg-teal-500" style={{ height: `${(d.completed_minutes / max) * 100}%` }} />
            </div>
            <span className={`mt-1 text-[10px] ${d.date === today ? 'font-bold text-teal-700' : 'text-slate-500'}`}>
              {formatDate(d.date, { weekday: days.length > 7 ? 'narrow' : 'short' })}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-2 flex items-center gap-3 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-teal-100" /> Planned</span>
        <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-teal-500" /> Completed</span>
      </p>
    </section>
  );
}
