import { Link } from 'react-router-dom';
import type { DashboardToday, WorkloadStatus } from '../../types/dashboard';
import { formatMinutes } from '../../utils/format';
import { formatLongDateParts } from '../../utils/time';

const STATUS: Record<WorkloadStatus, string> = {
  Free: 'bg-slate-100 text-slate-700',
  Balanced: 'bg-green-100 text-green-800',
  'Almost full': 'bg-amber-100 text-amber-800',
  Full: 'bg-orange-100 text-orange-800',
  Overloaded: 'bg-red-100 text-red-800',
};

/** Read-only numbers for today: planned, completed, remaining, tasks and how full the day is. */
export function TodaySummary({ today }: { today: DashboardToday }) {
  const longDate = formatLongDateParts({ date: today.date, hour: 0, minute: 0, second: 0 }).replace(/^(\w+) /, '$1, ');

  return (
    <section aria-label="Today" data-testid="today-summary" className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Today</h2>
          <p className="text-sm text-slate-500">{longDate}</p>
        </div>
        <span data-testid="workload-status" className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS[today.workload_status] ?? STATUS.Balanced}`}>{today.workload_status}</span>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-3">
        <div><dt className="text-xs text-slate-500">Planned</dt><dd data-testid="today-planned" className="text-lg font-bold text-slate-900">{formatMinutes(today.planned_minutes)}</dd></div>
        <div><dt className="text-xs text-slate-500">Completed</dt><dd data-testid="today-completed" className="text-lg font-bold text-slate-900">{formatMinutes(today.completed_minutes)}</dd></div>
        <div><dt className="text-xs text-slate-500">Remaining</dt><dd data-testid="today-remaining" className="text-lg font-bold text-slate-900">{formatMinutes(Math.max(0, today.remaining_minutes))}</dd></div>
      </dl>

      <p data-testid="today-tasks" className="mt-4 text-sm text-slate-700">Tasks: <span className="font-semibold">{today.completed_tasks} of {today.total_tasks} completed</span></p>
      <p data-testid="today-capacity" className="mt-1 text-sm text-slate-700">
        Capacity used: <span className="font-semibold">{Math.round(today.capacity_used_percentage)}%</span>
        <span className="text-slate-500"> of {formatMinutes(today.daily_capacity_minutes)}</span>
      </p>

      <Link to="/timetable" className="mt-4 inline-block text-sm font-semibold text-blue-700 hover:underline">View timetable</Link>
    </section>
  );
}
