import { StatusPill } from '../calendar/DailyWorkloadSummary';
import type { DailyWorkload } from '../../types/calendar';
import { formatMinutes } from '../../utils/format';

export function TodayWorkloadMini({ workload, completedMinutes = 0 }: { workload: DailyWorkload; completedMinutes?: number }) {
  const remaining = Math.max(0, workload.daily_planned_minutes - completedMinutes);
  return (
    <div data-testid="today-workload" className="text-sm text-slate-700">
      <div className="flex items-center gap-2"><span className="font-semibold">Today</span><StatusPill status={workload.daily_status} /></div>
      <p className="mt-0.5 text-xs text-slate-500">
        {formatMinutes(workload.daily_planned_minutes)} planned · {formatMinutes(completedMinutes)} done · {formatMinutes(remaining)} left · capacity {formatMinutes(workload.capacity_minutes)}
      </p>
    </div>
  );
}
