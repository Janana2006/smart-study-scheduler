import { Link } from 'react-router-dom';
import type { TimetableEntry } from '../../types/timetable';
import { formatHM, type ClockFormat } from '../../utils/time';
import { CATEGORY_STYLE } from '../calendar/categories';

const GROUP: Record<string, string> = {
  exam_study: 'EXAM', exam_revision: 'EXAM', past_paper: 'EXAM', exam: 'EXAM',
  project_work: 'PROJECT', project_review: 'PROJECT', self_study: 'SELF STUDY',
};

/** Sleep is protected internally but is never shown on the Dashboard. */
const isSleep = (e: TimetableEntry) => e.category === 'unavailable' && /sleep/i.test(e.title);

/** Today's real scheduled items as a vertical timeline. */
export function TodayTimeline({ entries, format }: { entries: TimetableEntry[]; format: ClockFormat }) {
  const visible = entries.filter((e) => !isSleep(e));

  return (
    <section aria-label="Today's timetable" data-testid="today-timeline" className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">Today’s timetable</h2>
        <Link to="/timetable" className="text-sm font-semibold text-blue-700 hover:underline">View full timetable</Link>
      </div>

      {visible.length === 0 ? (
        <div data-testid="timeline-empty" className="mt-4 rounded-2xl border border-dashed border-slate-300 p-6 text-center">
          <p className="font-semibold text-slate-800">Nothing is planned for today.</p>
          <p className="mt-1 text-sm text-slate-500">Open the Timetable tab to view or add work.</p>
        </div>
      ) : (
        <ol className="mt-4 space-y-3">
          {visible.map((e) => {
            const style = CATEGORY_STYLE[e.category];
            const fixed = e.origin === 'FIXED';
            const done = e.status === 'Completed';
            const tokens = fixed
              ? ['FIXED', style?.label ?? e.event_type, ...(e.status !== 'Pending' ? [e.status] : [])]
              : [GROUP[e.category] ?? 'TASK', e.origin, e.status];
            const border = e.status === 'Missed' ? 'border-2 border-red-400' : e.status === 'Rescheduled' ? 'border border-dashed border-orange-400' : 'border border-slate-200';
            const end = e.end_time === '00:00' ? '24:00' : e.end_time;

            return (
              <li key={e.id} data-testid={`timeline-${e.id}`} className={`flex gap-3 ${done ? 'opacity-60' : ''}`}>
                <div className="w-28 shrink-0 pt-3 text-right text-sm font-semibold text-slate-600" data-testid="timeline-time">
                  {formatHM(e.start_time, format)}–{formatHM(end, format)}
                </div>
                <div data-testid="timeline-card" className={`relative flex-1 overflow-hidden rounded-2xl bg-white p-3 ${border}`}>
                  <span aria-hidden data-testid="timeline-bar" className={`absolute inset-y-0 left-0 w-1.5 ${style?.bar ?? 'bg-slate-400'}`} />
                  <div className="pl-2">
                    <h3 className={`font-semibold text-slate-900 ${done ? 'line-through decoration-slate-400' : ''}`}>{e.title}</h3>
                    <p data-testid="timeline-tags" className="text-xs font-semibold tracking-wide text-slate-500">{tokens.join(' · ')}</p>
                    <p data-testid="timeline-meta" className="mt-0.5 text-sm text-slate-600">
                      {e.minutes} minutes{e.is_work ? ` · ${e.priority} priority` : ''}{e.related_name ? ` · ${e.related_name}` : ''}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
