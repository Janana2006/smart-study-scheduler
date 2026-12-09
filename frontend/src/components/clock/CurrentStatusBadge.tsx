import type { NowState, NowStatusKind } from '../../utils/time';

const STYLE: Record<NowStatusKind, string> = {
  sleeping: 'bg-slate-700 text-white',
  lecture: 'bg-orange-100 text-orange-900 ring-1 ring-orange-300',
  fixed_event: 'bg-red-100 text-red-900 ring-1 ring-red-300',
  working: 'bg-blue-100 text-blue-900 ring-1 ring-blue-300',
  break: 'bg-yellow-100 text-yellow-900 ring-1 ring-yellow-300',
  free: 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-300',
};

export function CurrentStatusBadge({ state }: { state: NowState }) {
  return (
    <span data-testid="current-status" data-kind={state.kind} className={`inline-flex max-w-full items-center rounded-full px-3 py-1 text-sm font-semibold ${STYLE[state.kind]}`}>
      <span className="truncate">{state.label}</span>
    </span>
  );
}
