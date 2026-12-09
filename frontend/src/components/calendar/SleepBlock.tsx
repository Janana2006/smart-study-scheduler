import { toMinutes } from '../../utils/time';

export const HOUR_PX = 48;

export function SleepBlock({ startTime, endTime }: { startTime: string; endTime: string }) {
  const top = (toMinutes(startTime) / 60) * HOUR_PX;
  const height = ((toMinutes(endTime) - toMinutes(startTime)) / 60) * HOUR_PX;
  return (
    <div
      data-testid="sleep-block"
      title={`Sleep ${startTime}–${endTime} (nothing is scheduled here)`}
      style={{ top, height }}
      className="pointer-events-none absolute inset-x-0 z-0 flex items-start justify-center bg-slate-700/85 pt-1 text-[11px] font-medium text-slate-100"
    >
      Sleep {startTime}–{endTime}
    </div>
  );
}
