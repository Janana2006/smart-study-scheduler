import type { DailyWorkload, DailyStatus } from '../../types/calendar';
import { formatMinutes } from '../../utils/format';

export const STATUS_STYLE: Record<DailyStatus, string> = {
  Balanced: 'bg-emerald-100 text-emerald-800',
  'Almost full': 'bg-yellow-100 text-yellow-800',
  Full: 'bg-orange-100 text-orange-800',
  Overloaded: 'bg-red-100 text-red-800',
};

export function StatusPill({ status }: { status: DailyStatus }) {
  return <span data-testid="daily-status" className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>{status}</span>;
}

export function DailyWorkloadSummary({ day, detailed = true }: { day: DailyWorkload; detailed?: boolean }) {
  const pct = Math.min(100, day.workload_percentage);
  return (
    <section aria-label="Daily workload" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-800">Daily workload</span>
        <StatusPill status={day.daily_status} />
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(day.workload_percentage)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full ${day.is_overloaded ? 'bg-red-500' : day.daily_status === 'Balanced' ? 'bg-emerald-500' : 'bg-orange-400'}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {formatMinutes(day.daily_planned_minutes)} planned of {formatMinutes(day.capacity_minutes)} capacity ({Math.round(day.workload_percentage)}%)
      </p>
      {detailed && (
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
          <dt>Available</dt><dd className="text-right">{formatMinutes(day.daily_available_minutes)}</dd>
          <dt>Fixed events</dt><dd className="text-right">{formatMinutes(day.daily_fixed_event_minutes)}</dd>
          <dt>Free</dt><dd className="text-right">{formatMinutes(day.daily_free_minutes)}</dd>
          <dt>Remaining capacity</dt><dd className="text-right">{day.daily_remaining_capacity < 0 ? `-${formatMinutes(-day.daily_remaining_capacity)}` : formatMinutes(day.daily_remaining_capacity)}</dd>
        </dl>
      )}
      {day.is_overloaded && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 p-2 text-xs font-medium text-red-800">
          This day is overloaded. Flexible work has been moved to the next available slots.
        </p>
      )}
    </section>
  );
}
