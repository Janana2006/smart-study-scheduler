import type { CalendarItem } from '../../types/calendar';
import type { ClockFormat } from '../../utils/time';
import { formatHM } from '../../utils/time';
import { formatDate } from '../../utils/format';
import { CATEGORY_STYLE, TYPE_LABEL } from './categories';
import { FixedEventBadge, FlexibleEventBadge } from './badges';

export function UpcomingWorkList({ items, format = '24h', onSelect }: { items: CalendarItem[]; format?: ClockFormat; onSelect?: (i: CalendarItem) => void }) {
  return (
    <section aria-label="Upcoming work" className="rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="mb-2 text-sm font-bold text-slate-900">Upcoming work</h2>
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing is scheduled yet.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.id}>
              <button onClick={() => onSelect?.(i)} className="flex w-full items-start gap-2 rounded-lg p-1.5 text-left hover:bg-slate-50">
                <span className={`mt-1 h-3 w-3 shrink-0 rounded ${CATEGORY_STYLE[i.category]?.swatch}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-800">{i.title}</span>
                  <span className="block text-xs text-slate-500">
                    {formatDate(i.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatHM(i.start_time, format)}–{formatHM(i.end_time, format)} · {TYPE_LABEL[i.event_type]}
                  </span>
                  {i.related_name && <span className="block truncate text-xs text-slate-400">{i.related_name}</span>}
                  {i.reschedule_reason && <span className="block text-xs text-orange-700">Moved: {i.reschedule_reason}</span>}
                </span>
                {i.is_fixed ? <FixedEventBadge /> : <FlexibleEventBadge />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
