import { Link } from 'react-router-dom';
import type { DeadlineItem, DeadlineStatus } from '../../types/dashboard';
import { formatDate } from '../../utils/format';
import { formatHM, type ClockFormat } from '../../utils/time';

const STATUS: Record<DeadlineStatus, string> = {
  Overdue: 'bg-red-100 text-red-800',
  'Due today': 'bg-orange-100 text-orange-800',
  'Due within 3 days': 'bg-orange-100 text-orange-800',
  'Due within 7 days': 'bg-amber-100 text-amber-800',
  Later: 'bg-slate-100 text-slate-700',
};

const TYPE: Record<DeadlineItem['type'], string> = { exam: 'Exam', project: 'Project', self_study_plan: 'Self study plan', fixed_event: 'Fixed event' };

const remaining = (d: number) => (d < 0 ? `${-d} ${d === -1 ? 'day' : 'days'} overdue` : d === 0 ? 'Today' : `${d} ${d === 1 ? 'day' : 'days'} left`);

/** Exam dates, project deadlines, study-plan end dates and the next fixed events. Links only navigate. */
export function UpcomingDeadlines({ items, format }: { items: DeadlineItem[]; format: ClockFormat }) {
  return (
    <section aria-label="Upcoming deadlines" data-testid="upcoming-deadlines" className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
      <h2 className="text-lg font-bold text-slate-900">Upcoming deadlines</h2>

      {items.length === 0 ? (
        <p data-testid="deadlines-empty" className="mt-3 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">No upcoming deadlines.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((d) => (
            <li key={`${d.type}-${d.id}`} data-testid={`deadline-${d.type}-${d.id}`} className={`rounded-2xl border p-3 ${d.warning ? 'border-orange-300 bg-orange-50/40' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{d.title}</p>
                  <p className="text-xs text-slate-500">
                    {TYPE[d.type]} · {formatDate(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}{d.time ? ` ${formatHM(d.time, format)}` : ''} · <span data-testid="deadline-days">{remaining(d.days_remaining)}</span>
                  </p>
                </div>
                <span data-testid="deadline-status" className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[d.deadline_status]}`}>{d.deadline_status}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                {d.progress !== null ? <span data-testid="deadline-progress" className="text-slate-600">Progress {Math.round(d.progress)}%</span> : <span />}
                <Link to={d.link} className="font-semibold text-blue-700 hover:underline">{d.link_label}</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
