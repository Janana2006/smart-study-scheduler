import type { SelfStudyProgress } from '../../types/selfStudyProgress';
import { formatDate, formatMinutes } from '../../utils/format';
import { ProgressBar } from '../ProgressBar';

/** This week's study time, the streak and the session counts. */
export function WeekCard({ progress }: { progress: SelfStudyProgress }) {
  const w = progress.this_week;
  const pct = w.planned_minutes > 0 ? (w.completed_minutes / w.planned_minutes) * 100 : 0;
  return (
    <section aria-label="This week" data-testid="week-card" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">This week</h3>
      <p className="text-xs text-slate-500">{formatDate(w.from, { day: 'numeric', month: 'short' })} – {formatDate(w.to, { day: 'numeric', month: 'short' })}</p>
      <p className="mt-2 text-2xl font-bold text-teal-700" data-testid="week-hours">{formatMinutes(w.completed_minutes)}</p>
      <p className="text-xs text-slate-500">studied of {formatMinutes(w.planned_minutes)} planned · {w.sessions_completed}/{w.sessions_total} sessions</p>
      <div className="mt-2"><ProgressBar value={pct} label="This week's study time" /></div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-slate-500">Study streak</dt>
          <dd data-testid="streak" className="font-semibold text-slate-900">{progress.streak_days} {progress.streak_days === 1 ? 'day' : 'days'}{progress.streak_days >= 3 ? ' 🔥' : ''}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Missed sessions</dt>
          <dd data-testid="missed-count" className={`font-semibold ${progress.sessions_missed > 0 ? 'text-red-700' : 'text-slate-900'}`}>{progress.sessions_missed}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Sessions done</dt>
          <dd className="font-semibold text-slate-900">{progress.sessions_completed}/{progress.sessions_total}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">To do</dt>
          <dd className="font-semibold text-slate-900">{progress.sessions_pending}</dd>
        </div>
      </dl>
    </section>
  );
}
