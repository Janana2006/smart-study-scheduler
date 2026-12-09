import type { Suggestion } from '../../types/calendar';
import { useClockFormat } from '../../hooks/useClockFormat';
import { formatDate } from '../../utils/format';
import { formatHM } from '../../utils/time';

/** Suggested free slots. Nothing here overlaps an event or falls in sleep time. */
export function FreeSlotPicker({ slots, onPick, title = 'Available free slots' }: { slots: Suggestion[]; onPick: (slot: Suggestion) => void; title?: string }) {
  const format = useClockFormat();
  if (slots.length === 0) {
    return <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">No free slot was found before the deadline.</p>;
  }
  return (
    <section aria-label={title} data-testid="free-slot-picker">
      <h3 className="mb-1 text-sm font-semibold text-slate-800">{title}</h3>
      <ul className="space-y-1.5">
        {slots.map((s) => (
          <li key={`${s.date}-${s.start_time}`}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className="flex w-full items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-left text-sm hover:bg-emerald-100"
            >
              <span>
                <span className="font-medium">{formatDate(s.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                {' '}{formatHM(s.start_time, format)}–{formatHM(s.end_time, format)}
              </span>
              <span className="text-xs text-emerald-800">{s.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
