import type { SelfStudyActivityItem } from '../../types/selfStudyProgress';
import { formatDate, formatMinutes } from '../../utils/format';
import { formatHM, type ClockFormat } from '../../utils/time';

const ICON: Record<string, { mark: string; style: string }> = {
  task_completed: { mark: '✓', style: 'bg-emerald-100 text-emerald-800' },
  task_uncompleted: { mark: '↺', style: 'bg-slate-100 text-slate-700' },
  task_missed: { mark: '!', style: 'bg-red-100 text-red-800' },
};

/** The self-study progress log, newest first. */
export function RecentActivity({ items, format }: { items: SelfStudyActivityItem[]; format: ClockFormat }) {
  return (
    <section aria-label="Recent activity" data-testid="recent-activity" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">Recent activity</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">Nothing yet. Complete a session and it shows up here.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {items.map((a) => {
            const icon = ICON[a.action] ?? ICON.task_uncompleted;
            const [date, time] = a.at.split(' ');
            return (
              <li key={a.id} data-testid={`activity-${a.id}`} className="flex items-start gap-2 text-sm">
                <span aria-hidden className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${icon.style}`}>{icon.mark}</span>
                <div className="min-w-0">
                  <p className="truncate text-slate-800"><span className="font-medium">{a.label}</span> · {a.title}</p>
                  <p className="text-xs text-slate-500">
                    {formatMinutes(a.minutes)} · {formatDate(date, { day: 'numeric', month: 'short' })} {formatHM(time, format)}{a.linked ? ' · counts towards a lesson' : ''}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
