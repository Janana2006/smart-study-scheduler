import { TimeGrid } from './TimeGrid';
import { DailyWorkloadSummary } from './DailyWorkloadSummary';
import type { CalendarItem, DailyWorkload, FreeSlot } from '../../types/calendar';
import type { ClockFormat } from '../../utils/time';
import { formatMinutes } from '../../utils/format';
import { formatHM } from '../../utils/time';

/** One day: the hour grid plus the free work periods and the day's workload. */
export function DailySchedule(props: {
  date: string; events: CalendarItem[]; freeSlots: FreeSlot[]; showFree: boolean;
  workload?: DailyWorkload; format: ClockFormat; today: string; nowMinutes: number;
  onSlotClick: (date: string, time: string, at: { x: number; y: number }) => void; onPastSlotClick?: (date: string, time: string) => void; onSelect: (i: CalendarItem) => void;
  onDropItem: (i: CalendarItem, date: string, start: string) => void;
}) {
  const { date, workload, ...rest } = props;
  const free = props.freeSlots.filter((f) => f.date === date);
  const fixed = props.events.filter((e) => e.date === date && e.is_fixed && !e.all_day);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
      <TimeGrid days={[date]} {...rest} />
      <aside className="space-y-3" aria-label="Day overview">
        {workload && <DailyWorkloadSummary day={workload} />}
        <section aria-label="Free work periods" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <h3 className="font-semibold text-slate-800">Free work periods</h3>
          {free.length === 0 ? <p className="mt-1 text-xs text-slate-500">No free time left on this day.</p> : (
            <ul className="mt-1 space-y-1 text-xs text-slate-600">
              {free.map((f) => <li key={f.start_time} data-testid="free-period">{formatHM(f.start_time, props.format)}–{formatHM(f.end_time, props.format)} · {formatMinutes(f.minutes)}</li>)}
            </ul>
          )}
        </section>
        {fixed.length > 0 && (
          <section aria-label="Fixed events today" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
            <h3 className="font-semibold text-slate-800">Fixed today</h3>
            <ul className="mt-1 space-y-1 text-xs text-slate-600">{fixed.map((f) => <li key={f.id}>🔒 {f.title} · {formatHM(f.start_time, props.format)}–{formatHM(f.end_time, props.format)}</li>)}</ul>
          </section>
        )}
      </aside>
    </div>
  );
}