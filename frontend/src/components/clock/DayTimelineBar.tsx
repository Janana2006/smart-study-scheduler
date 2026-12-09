import { CATEGORY_STYLE, SLEEP_STYLE } from '../calendar/categories';
import type { NowItem } from '../../utils/time';
import { toMinutes } from '../../utils/time';
import type { Category } from '../../types/calendar';

type BarItem = NowItem & { category: Category };

/** 00:00–24:00 bar: sleep in dark gray, fixed events and work in their colours, and a moving "now" marker. */
export function DayTimelineBar({ items, sleep, nowMinutes, date }: { items: BarItem[]; sleep: { start: string; end: string }; nowMinutes: number; date: string }) {
  const s = toMinutes(sleep.start);
  const e = toMinutes(sleep.end);
  const sleepSegs = s === e ? [] : s < e ? [[s, e]] : [[0, e], [s, 1440]];
  const pct = (m: number) => `${(m / 1440) * 100}%`;
  const segs = items
    .filter((i) => !['Rescheduled', 'Missed', 'Skipped', 'Cancelled'].includes(i.status))
    .map((i) => {
      const start = i.start_at.slice(0, 10) < date ? 0 : toMinutes(i.start_at.slice(11, 16));
      const end = i.end_at.slice(0, 10) > date ? 1440 : toMinutes(i.end_at.slice(11, 16));
      return { i, start, end };
    })
    .filter((x) => x.end > x.start);

  return (
    <div>
      <div data-testid="day-timeline" className="relative h-4 overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Today timeline">
        {sleepSegs.map(([a, b]) => (
          <span key={a} data-testid="timeline-sleep" className={`absolute inset-y-0 ${SLEEP_STYLE.bar}`} style={{ left: pct(a), width: pct(b - a) }} />
        ))}
        {segs.map(({ i, start, end }) => (
          <span key={i.id} data-testid="timeline-segment" data-fixed={i.is_fixed} title={i.title}
            className={`absolute inset-y-0.5 rounded ${CATEGORY_STYLE[i.category]?.bar ?? 'bg-blue-500'} ${i.status === 'Completed' ? 'opacity-40' : ''}`}
            style={{ left: pct(start), width: pct(end - start) }} />
        ))}
        <span data-testid="timeline-now" className="absolute inset-y-0 z-10 w-0.5 bg-red-600" style={{ left: pct(nowMinutes) }} />
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] text-slate-400"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
    </div>
  );
}
