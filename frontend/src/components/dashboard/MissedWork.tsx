import { Link } from 'react-router-dom';
import type { MissedItem } from '../../types/dashboard';
import { formatDate, formatMinutes } from '../../utils/format';
import { formatHM, type ClockFormat } from '../../utils/time';

const TYPE: Record<string, string> = {
  exam_study: 'Exam', exam_revision: 'Exam', past_paper: 'Exam', project_work: 'Project', project_review: 'Project', self_study: 'Self study',
};

/** Missed and overdue work. Nothing is deleted or moved here; Reschedule just opens the Timetable on that day. */
export function MissedWork({ items, format }: { items: MissedItem[]; format: ClockFormat }) {
  if (items.length === 0) {
    return <p data-testid="missed-empty" className="rounded-3xl bg-white p-5 text-sm font-medium text-emerald-800 shadow-sm ring-1 ring-slate-100">You are up to date.</p>;
  }

  return (
    <section aria-label="Missed or overdue work" data-testid="missed-work" className="rounded-3xl border border-red-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold text-slate-900">Missed or overdue work</h2>
      <ul className="mt-3 space-y-2">
        {items.map((m) => (
          <li key={m.id} data-testid={`missed-${m.id}`} className="rounded-2xl border border-red-200 bg-red-50/40 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{m.title}</p>
                <p className="text-xs text-slate-500">
                  {TYPE[m.category] ?? 'Task'} · {formatDate(m.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatHM(m.start_time, format)}–{formatHM(m.end_time === '00:00' ? '24:00' : m.end_time, format)} · {formatMinutes(m.minutes)}
                  {m.related_name ? ` · ${m.related_name}` : ''}
                </p>
              </div>
              <span data-testid="missed-status" className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">{m.status}</span>
            </div>
            {m.can_reschedule && <Link to={`/timetable?date=${m.date}`} className="mt-2 inline-block text-sm font-semibold text-blue-700 hover:underline">Reschedule</Link>}
          </li>
        ))}
      </ul>
    </section>
  );
}
