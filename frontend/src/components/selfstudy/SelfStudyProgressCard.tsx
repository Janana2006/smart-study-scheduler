import type { SelfStudyProgressStatus } from '../../types/selfStudyProgress';
import { formatPercent } from '../../utils/format';
import { ProgressBar } from '../ProgressBar';

const STATUS_STYLE: Record<string, string> = {
  Ahead: 'bg-emerald-100 text-emerald-800',
  'On Track': 'bg-blue-100 text-blue-800',
  Behind: 'bg-amber-100 text-amber-800',
  Completed: 'bg-emerald-100 text-emerald-800',
};

export interface ProgressStat { label: string; value: string }

interface Props {
  title: string;
  /** Actual / expected / difference come straight from the API. */
  actual: number;
  expected: number;
  difference: number;
  status: SelfStudyProgressStatus | null;
  /** False when there is nothing to measure yet (no lessons, no sessions). */
  hasWork: boolean;
  emptyText: string;
  stats: ProgressStat[];
  warnings?: string[];
  statusTestId?: string;
}

/** Same layout as the exam and project progress cards: actual vs expected, the bar with its "expected" marker, key numbers. */
export function SelfStudyProgressCard({ title, actual, expected, difference, status, hasWork, emptyText, stats, warnings = [], statusTestId = 'progress-status' }: Props) {
  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-100" aria-label={title}>
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">{title}</h2>
        {status ? (
          <span data-testid={statusTestId} className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[status]}`}>{status}</span>
        ) : (
          <span data-testid={statusTestId} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">Nothing planned yet</span>
        )}
      </div>

      <div className="mt-4 grid gap-6 sm:grid-cols-2">
        <div>
          <p className="text-sm text-slate-500">Actual progress</p>
          <p className="text-4xl font-bold text-teal-700" data-testid="actual-progress">{formatPercent(actual)}</p>
        </div>
        <div>
          <p className="text-sm text-slate-500">Expected by today</p>
          <p className="text-4xl font-bold text-slate-700" data-testid="expected-progress">{formatPercent(expected)}</p>
        </div>
      </div>

      <div className="mt-5">
        <ProgressBar value={actual} expected={expected} label={`${title}: actual progress`} />
        <p className="mt-2 text-sm text-slate-600" data-testid="progress-difference">
          {hasWork ? `Difference: ${difference > 0 ? '+' : ''}${difference.toFixed(1)}% versus plan` : emptyText}
        </p>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label}>
            <dt className="text-slate-500">{s.label}</dt>
            <dd className="text-lg font-semibold text-slate-900">{s.value}</dd>
          </div>
        ))}
      </dl>

      {warnings.map((w) => (
        <p key={w} role="alert" data-testid="progress-warning" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">⚠ {w}</p>
      ))}
    </section>
  );
}
