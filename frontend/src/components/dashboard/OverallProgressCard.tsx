import { Link } from 'react-router-dom';
import type { OverallProgress, OverallStatus } from '../../types/dashboard';
import { formatMinutes } from '../../utils/format';

/** Status colour: gray, light blue, blue, green, orange, red, dark green. */
const STATUS: Record<OverallStatus, { pill: string; bar: string }> = {
  'No work planned': { pill: 'bg-slate-100 text-slate-600', bar: 'bg-slate-300' },
  'Not started': { pill: 'bg-sky-100 text-sky-800', bar: 'bg-sky-300' },
  'In progress': { pill: 'bg-blue-100 text-blue-800', bar: 'bg-blue-600' },
  'On track': { pill: 'bg-green-100 text-green-800', bar: 'bg-green-500' },
  'Needs attention': { pill: 'bg-orange-100 text-orange-800', bar: 'bg-orange-500' },
  Behind: { pill: 'bg-red-100 text-red-800', bar: 'bg-red-500' },
  Completed: { pill: 'bg-emerald-200 text-emerald-900', bar: 'bg-emerald-700' },
};

const clamp = (n: number) => Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0));

/** 0 -> "0%", 100 -> "100%", otherwise one decimal: 43.75 -> "43.8%". */
export const formatOverallPercent = (n: number): string => {
  const v = clamp(n);
  return v === 0 || v === 100 ? `${v}%` : `${v.toFixed(1)}%`;
};

const tasks = (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`;

/** The ONE progress card on the Dashboard: exam sessions, project sessions, self study and manual tasks together. */
export function OverallProgressCard({ progress }: { progress: OverallProgress }) {
  const pct = clamp(progress.percentage);
  const remainingTasks = Math.max(0, progress.remaining_tasks);
  const remainingMinutes = Math.max(0, progress.remaining_minutes);
  const empty = progress.total_planned_minutes === 0 && progress.total_tasks === 0;
  const style = STATUS[progress.status] ?? STATUS['In progress'];

  return (
    <section aria-label="Overall progress" data-testid="overall-progress" className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="text-lg font-bold text-slate-900">Overall progress</h2>
        <span data-testid="overall-status" className={`rounded-full px-3 py-1 text-xs font-semibold ${style.pill}`}>{progress.status}</span>
      </div>

      {empty ? (
        <div data-testid="overall-empty" className="mt-3">
          <p className="text-base font-semibold text-slate-800">No work planned yet.</p>
          <p className="mt-0.5 text-sm text-slate-600">Add an exam, project, or self-study task from the relevant tab to start tracking.</p>
          <p className="mt-2 flex flex-wrap gap-3 text-sm font-medium">
            <Link to="/exams" className="text-blue-700 hover:underline">Go to Exams</Link>
            <Link to="/projects" className="text-blue-700 hover:underline">Go to Projects</Link>
            <Link to="/self-study" className="text-blue-700 hover:underline">Go to Self Study</Link>
          </p>
        </div>
      ) : (
        <>
          <p data-testid="overall-summary" className="mt-3 text-xl font-bold text-slate-900 sm:text-2xl">
            {progress.completed_tasks} of {progress.total_tasks} tasks completed
          </p>
          <p data-testid="overall-time-line" className="mt-0.5 text-sm text-slate-600">
            {formatMinutes(progress.completed_minutes)} completed · {formatMinutes(progress.total_planned_minutes)} planned · {formatMinutes(remainingMinutes)} remaining
          </p>
        </>
      )}

      <div className="mt-4 flex items-center gap-3">
        <div className="h-4 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Overall progress"
          aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <div data-testid="overall-bar-fill" className={`h-4 rounded-full transition-all ${style.bar}`} style={{ width: `${pct}%` }} />
        </div>
        <span data-testid="overall-percentage" className="w-16 shrink-0 text-right text-lg font-bold text-slate-900">{formatOverallPercent(pct)}</span>
      </div>

      <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl bg-slate-50 p-3">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Completed</dt>
          <dd data-testid="overall-completed-time" className="text-xl font-bold text-slate-900">{formatMinutes(progress.completed_minutes)}</dd>
          <dd data-testid="overall-completed-count" className="text-sm text-slate-600">{tasks(progress.completed_tasks)}</dd>
        </div>
        <div className="rounded-2xl bg-slate-50 p-3">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Total planned</dt>
          <dd data-testid="overall-total-time" className="text-xl font-bold text-slate-900">{formatMinutes(progress.total_planned_minutes)}</dd>
          <dd data-testid="overall-total-count" className="text-sm text-slate-600">{tasks(progress.total_tasks)}</dd>
        </div>
        <div className="rounded-2xl bg-slate-50 p-3">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Remaining</dt>
          <dd data-testid="overall-remaining-time" className="text-xl font-bold text-slate-900">{formatMinutes(remainingMinutes)}</dd>
          <dd data-testid="overall-remaining-count" className="text-sm text-slate-600">{tasks(remainingTasks)}</dd>
        </div>
      </dl>

      <div className="mt-5 flex justify-end">
        <Link to="/all-tasks" className="inline-flex min-h-11 items-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">View all tasks</Link>
      </div>
    </section>
  );
}
