import { TYPE_LABEL } from '../calendar/categories';
import { formatCountdown, formatHM, type ClockFormat, type NowState } from '../../utils/time';
import type { EventType } from '../../types/calendar';

export function NextEventCountdown({ state, format }: { state: NowState; format: ClockFormat }) {
  if (!state.next || state.secondsUntilNext === null) {
    return <p data-testid="next-event" className="text-sm text-slate-500">Nothing else is scheduled soon.</p>;
  }
  const n = state.next;
  return (
    <p data-testid="next-event" className="text-sm text-slate-700">
      <span className="font-semibold">Next:</span> {n.title}{' '}
      <span className="text-slate-500">({TYPE_LABEL[n.event_type as EventType] ?? n.event_type}) at {formatHM(n.start_at.slice(11, 16), format)}</span>
      {' · '}in <span data-testid="next-countdown" className="font-semibold tabular-nums">{formatCountdown(state.secondsUntilNext)}</span>
    </p>
  );
}
