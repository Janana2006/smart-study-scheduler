import type { CSSProperties, DragEvent } from 'react';
import type { CalendarItem } from '../../types/calendar';
import type { ClockFormat } from '../../utils/time';
import { formatHM } from '../../utils/time';
import { eventClasses, TYPE_LABEL } from './categories';
import { FixedEventBadge, FlexibleEventBadge } from './badges';

interface Props {
  item: CalendarItem;
  format?: ClockFormat;
  style?: CSSProperties;
  compact?: boolean;
  onClick?: (item: CalendarItem) => void;
  onDragStart?: (e: DragEvent, item: CalendarItem) => void;
}

/** A calendar block. Fixed events and flexible work look different (lock badge, solid vs dashed edge). */
export function CalendarEvent({ item, format = '24h', style, compact = false, onClick, onDragStart }: Props) {
  const draggable = item.movable || (item.source === 'calendar_event' && item.is_fixed);
  const struck = item.status === 'Rescheduled';
  const range = `${formatHM(item.start_time, format)}–${formatHM(item.end_time === '00:00' ? '24:00' : item.end_time, format)}`;

  return (
    <button
      type="button"
      data-testid={`event-${item.id}`}
      data-kind={item.kind}
      data-status={item.status}
      draggable={draggable}
      onDragStart={(e) => onDragStart?.(e, item)}
      onClick={() => onClick?.(item)}
      style={style}
      aria-label={`${item.title}, ${TYPE_LABEL[item.event_type]}, ${item.kind}, ${item.status}, ${range}`}
      className={`z-10 w-full overflow-hidden rounded-xl border-l-4 px-2 py-1 text-left text-xs leading-tight shadow-sm transition hover:-translate-y-px hover:shadow-md ${eventClasses(item)} ${
        item.is_fixed ? 'border-solid font-semibold' : 'border-l-4'
      } ${draggable ? 'cursor-grab' : 'cursor-pointer'}`}
    >
      <span className={`block truncate ${struck ? 'line-through' : ''}`}>
        {item.is_fixed ? '🔒 ' : ''}{item.title}
      </span>
      {!compact && (
        <>
          <span className="block truncate text-[11px] opacity-80">{range}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-1">
            {item.is_fixed ? <FixedEventBadge /> : <FlexibleEventBadge />}
            {item.has_conflict && <span className="rounded-full bg-red-600 px-1.5 text-[10px] font-semibold text-white">Conflict</span>}
            {item.status !== 'Pending' && <span className="text-[10px] uppercase tracking-wide opacity-80">{item.status}</span>}
          </span>
        </>
      )}
    </button>
  );
}
