import type { FocusItem } from '../../types/dashboard';
import { formatHM, type ClockFormat } from '../../utils/time';

const TYPE: Record<string, string> = {
  exam_study: 'Exam', exam_revision: 'Exam', past_paper: 'Exam', exam: 'Exam',
  project_work: 'Project', project_review: 'Project', self_study: 'Self study', lecture: 'Lecture', fixed_appointment: 'Fixed event',
};

const PRIORITY: Record<string, string> = { High: 'text-rose-700', Medium: 'text-amber-700', Low: 'text-slate-500' };

/** Today's unfinished work. Ticking an item completes the real record (the Timetable, Calendar and progress follow). */
export function FocusList({
  items, format, busyId, onComplete,
}: { items: FocusItem[]; format: ClockFormat; busyId: string | null; onComplete: (item: FocusItem) => void }) {
  return (
    <section aria-label="Today's focus" data-testid="focus-list" className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
      <h2 className="text-lg font-bold text-slate-900">Today’s focus</h2>

      {items.length === 0 ? (
        <p data-testid="focus-empty" className="mt-3 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">Nothing left to do today.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((i) => (
            <li key={i.id} data-testid={`focus-${i.id}`} className="flex items-start gap-3 rounded-2xl border border-slate-200 p-3">
              {i.can_complete ? (
                <button type="button" disabled={busyId === i.id} onClick={() => onComplete(i)} aria-label={`Mark ${i.title} as completed`}
                  className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border-2 border-slate-400 text-transparent transition hover:border-emerald-600 hover:text-emerald-600 disabled:opacity-50">✓</button>
              ) : (
                <span aria-hidden className="mt-0.5 h-6 w-6 shrink-0 rounded-md border-2 border-dashed border-slate-300" />
              )}
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">{i.title}</p>
                <p data-testid="focus-meta" className="text-sm text-slate-600">
                  {TYPE[i.category] ?? 'Task'} · {formatHM(i.start_time, format)}–{formatHM(i.end_time === '00:00' ? '24:00' : i.end_time, format)} · {i.minutes} minutes
                  {i.is_work && <> · <span className={`font-semibold ${PRIORITY[i.priority]}`}>{i.priority}</span></>}
                </p>
                <p className="text-xs text-slate-500">{[i.related_name, i.status].filter(Boolean).join(' · ')}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
