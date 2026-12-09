import type { ProjectProgress } from '../types/project';
import { formatMinutes, formatPercent } from '../utils/format';
import { ProgressBar } from './ProgressBar';
import { ProjectStatusBadge } from './ProjectStatusBadge';

/** All numbers come from the API's calculated project progress. */
export function ProjectProgressCard({ progress }: { progress: ProjectProgress }) {
  const diff = progress.progress_difference;
  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-100" aria-label="Project progress">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">Project progress</h2>
        <ProjectStatusBadge status={progress.progress_status} />
      </div>

      <div className="mt-4 grid gap-6 sm:grid-cols-2">
        <div>
          <p className="text-sm text-slate-500">Actual progress</p>
          <p className="text-4xl font-bold text-blue-700" data-testid="actual-progress">
            {formatPercent(progress.actual_progress)}
          </p>
        </div>
        <div>
          <p className="text-sm text-slate-500">Expected by today</p>
          <p className="text-4xl font-bold text-slate-700" data-testid="expected-progress">
            {formatPercent(progress.expected_progress)}
          </p>
        </div>
      </div>

      <div className="mt-5">
        <ProgressBar value={progress.actual_progress} expected={progress.expected_progress} label="Actual project progress" />
        <p className="mt-2 text-sm text-slate-600" data-testid="progress-difference">
          {progress.total_tasks === 0
            ? 'Add tasks to start tracking your progress.'
            : `Difference: ${diff > 0 ? '+' : ''}${diff.toFixed(1)}% versus plan`}
        </p>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
        <Stat label="Days to deadline" value={String(progress.days_remaining)} />
        <Stat label="Tasks done" value={`${progress.completed_tasks}/${progress.total_tasks}`} />
        <Stat label="Completed" value={formatMinutes(progress.completed_minutes)} />
        <Stat label="Remaining" value={formatMinutes(progress.remaining_minutes)} />
      </dl>

      {progress.overload_warning && progress.overload_message && (
        <p role="alert" className="mt-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          ⚠ {progress.overload_message}
        </p>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-lg font-semibold text-slate-900">{value}</dd>
    </div>
  );
}
