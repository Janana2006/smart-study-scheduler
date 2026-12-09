import { Link } from 'react-router-dom';
import type { Exam } from '../types';
import { useClockFormat } from '../hooks/useClockFormat';
import { formatDate, formatMinutes, formatPercent } from '../utils/format';
import { formatHM } from '../utils/time';
import { ProgressBar } from './ProgressBar';
import { StatusBadge } from './StatusBadge';

export function ExamCard({ exam }: { exam: Exam }) {
  const format = useClockFormat();
  const p = exam.progress;
  return (
    <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            <Link to={`/exams/${exam.id}`} className="hover:text-blue-700">
              {exam.name}
            </Link>
          </h2>
          <p className="text-sm text-slate-500">{exam.subject}</p>
        </div>
        <StatusBadge status={p.progress_status} />
      </div>

      <p className="mt-3 text-sm text-slate-600">
        {formatDate(exam.exam_date)} · <strong>{p.days_remaining}</strong> days remaining
      </p>

      <div className="mt-4">
        <div className="mb-1 flex justify-between text-sm">
          <span className="text-slate-600">Actual {formatPercent(p.actual_progress)}</span>
          <span className="text-slate-500">Expected {formatPercent(p.expected_progress)}</span>
        </div>
        <ProgressBar value={p.actual_progress} expected={p.expected_progress} label={`${exam.name} progress`} />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-slate-500">Lessons</dt>
          <dd className="font-semibold">
            {p.completed_lessons}/{p.total_lessons}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Studied</dt>
          <dd className="font-semibold">{formatMinutes(p.completed_minutes)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Remaining</dt>
          <dd className="font-semibold">{formatMinutes(p.remaining_minutes)}</dd>
        </div>
      </dl>

      <div className="mt-4 border-t border-slate-100 pt-3 text-sm">
        <h3 className="font-medium text-slate-700">Upcoming tasks</h3>
        {exam.upcoming_sessions.length === 0 ? (
          <p className="text-slate-400">No upcoming tasks</p>
        ) : (
          <ul className="mt-1 space-y-0.5 text-slate-600">
            {exam.upcoming_sessions.slice(0, 3).map((s) => (
              <li key={s.id}>
                {formatDate(s.scheduled_date, { day: 'numeric', month: 'short' })} {formatHM(s.start_time, format)} · {s.title}
              </li>
            ))}
          </ul>
        )}
        <h3 className="mt-3 font-medium text-slate-700">Missed tasks</h3>
        {p.missed_sessions === 0 ? (
          <p className="text-slate-400">None missed</p>
        ) : (
          <p className="text-amber-700">{p.missed_sessions} missed</p>
        )}
      </div>
    </article>
  );
}
