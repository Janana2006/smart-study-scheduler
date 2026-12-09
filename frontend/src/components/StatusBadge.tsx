import type { ProgressStatus } from '../types';

const styles: Record<ProgressStatus, string> = {
  Ahead: 'bg-emerald-100 text-emerald-800',
  'On Track': 'bg-blue-100 text-blue-800',
  Behind: 'bg-amber-100 text-amber-800',
};

export function StatusBadge({ status }: { status: ProgressStatus | null }) {
  if (!status) {
    return <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">No lessons yet</span>;
  }
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${styles[status]}`}>{status}</span>;
}
