import type { ProgressStatus } from '../types';
import { StatusBadge } from './StatusBadge';

/** Ahead / On Track / Behind from the API; "No tasks yet" until the project has tasks. */
export function ProjectStatusBadge({ status }: { status: ProgressStatus | null }) {
  if (!status) {
    return <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">No tasks yet</span>;
  }
  return <StatusBadge status={status} />;
}
