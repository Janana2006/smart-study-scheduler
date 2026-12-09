import { useRef, type DragEvent } from 'react';
import type { CalendarItem, FreeSlot } from '../../types/calendar';
import { formatHM, fromMinutes, toMinutes, type ClockFormat } from '../../utils/time';
import { CalendarEvent } from './CalendarEvent';
import { HOUR_PX } from './SleepBlock';

export const DRAG_MIME = 'application/x-examtrack-item';
const SNAP = 15;

/** True when a slot (snapped to 15 min) starts before the current quarter hour, or on a day that is over. */
export function isPastSlot(date: string, time: string, today: string, nowMinutes: number): boolean {
  if (date < today) return true;
  if (date > today) return false;
  return toMinutes(time) < Math.floor(nowMinutes / SNAP) * SNAP;
}

/** Height in pixels of the already-passed part of a day column. */
function pastHeight(date: string, today: string, nowMinutes: number): number {
  if (date < today) return HOUR_PX * 24;
  if (date > today) return 0;
  return (nowMinutes / 60) * HOUR_PX;
}

/** Pixels -> "HH:mm", snapped to 15 minutes and clamped to the day. */
export function timeFromOffset(offsetY: number): string {
  const minutes = Math.round(((offsetY / HOUR_PX) * 60) / SNAP) * SNAP;
  return fromMinutes(Math.max(0, Math.min(1440 - SNAP, minutes)));
}

interface Props {
  days: string[]; // YYYY-MM-DD
  events: CalendarItem[];
  freeSlots: FreeSlot[];
  showFree: boolean;
  format: ClockFormat;
  today: string;
  nowMinutes: number;
  onSlotClick: (date: string, time: string, at: { x: number; y: number }) => void;
  /** Called when an empty slot that is already in the past is clicked. */
  onPastSlotClick?: (date: string, time: string) => void;
  onSelect: (item: CalendarItem) => void;
  onDropItem: (item: CalendarItem, date: string, start: string) => void;
}

/** Hour grid with one column per day. Used for the weekly and the daily view. */
export function TimeGrid({ days, events, freeSlots, showFree, format, today, nowMinutes, onSlotClick, onPastSlotClick, onSelect, onDropItem }: Props) {
  const dragged = useRef<CalendarItem | null>(null);
  const hours = Array.from({ length: 24 }, (_, h) => h);

  const offsetY = (e: { clientY: number; currentTarget: Element }) => e.clientY - e.currentTarget.getBoundingClientRect().top;

  function onDrop(e: DragEvent<HTMLDivElement>, date: string) {
    e.preventDefault();
    const item = dragged.current;
    dragged.current = null;
    if (item) onDropItem(item, date, timeFromOffset(offsetY(e)));
  }

  return (
    <div data-testid="time-grid" className="overflow-x-auto rounded-3xl border border-indigo-100 bg-white shadow-lg shadow-indigo-100/60">
      <div className="flex min-w-[680px]">
        <div className="sticky left-0 z-30 w-14 shrink-0 bg-white pt-16 text-right text-[11px] font-medium text-indigo-300">
          {hours.map((h) => (
            <div key={h} style={{ height: HOUR_PX }} className="-mt-2 pr-2 pt-0.5">{h === 0 ? '' : formatHM(fromMinutes(h * 60), format).replace(':00', '')}</div>
          ))}
        </div>
        {days.map((date) => {
          const dayEvents = events.filter((e) => e.date === date && !e.all_day);
          const allDay = events.filter((e) => e.date === date && e.all_day);
          const d = new Date(`${date}T12:00:00`);
          const isToday = date === today;
          const weekend = d.getDay() === 0 || d.getDay() === 6;
          return (
            <div key={date} className={`min-w-0 flex-1 border-l border-indigo-50 ${weekend ? 'bg-violet-50/40' : ''}`}>
              <div className={`flex h-16 flex-col items-center justify-center gap-0.5 border-b border-indigo-50 px-1 ${isToday ? 'bg-gradient-to-b from-indigo-50 to-transparent' : ''}`}>
                <span className={`text-[10px] font-bold uppercase tracking-widest ${isToday ? 'text-indigo-600' : 'text-slate-400'}`}>
                  {d.toLocaleDateString('en-GB', { weekday: 'short' })}
                </span>
                <span className="flex items-center gap-1">
                  <span className={`grid h-7 min-w-7 place-items-center rounded-full px-1 text-sm font-bold ${isToday ? 'bg-gradient-to-br from-indigo-600 to-fuchsia-500 text-white shadow-md shadow-indigo-300' : 'text-slate-700'}`}>
                    {d.getDate()}
                  </span>
                  <span className="text-[10px] font-medium text-slate-400">{d.toLocaleDateString('en-GB', { month: 'short' })}</span>
                </span>
                {allDay.map((a) => <span key={a.id} data-testid={`allday-${a.id}`} className="max-w-full truncate rounded-full bg-rose-100 px-1.5 text-[10px] font-semibold text-rose-800">⚑ {a.title}</span>)}
              </div>
              <div
                data-testid={`day-column-${date}`}
                className="relative cursor-pointer"
                style={{ height: HOUR_PX * 24 }}
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const time = timeFromOffset(offsetY(e));
                  if (isPastSlot(date, time, today, nowMinutes)) { onPastSlotClick?.(date, time); return; }
                  onSlotClick(date, time, { x: e.clientX, y: e.clientY });
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => onDrop(e, date)}
              >
                {hours.map((h) => (
                  <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-slate-100" style={{ top: h * HOUR_PX }}>
                    <div className="absolute inset-x-0 border-t border-dashed border-slate-50" style={{ top: HOUR_PX / 2 }} />
                  </div>
                ))}

                {pastHeight(date, today, nowMinutes) > 0 && (
                  <div data-testid="past-overlay" aria-hidden title="This time has already passed"
                    className="pointer-events-none absolute inset-x-0 top-0 z-[5] cursor-not-allowed bg-slate-400/10 bg-[repeating-linear-gradient(135deg,transparent_0,transparent_6px,rgba(100,116,139,0.10)_6px,rgba(100,116,139,0.10)_7px)]"
                    style={{ height: pastHeight(date, today, nowMinutes) }} />
                )}

                {showFree && freeSlots.filter((f) => f.date === date).map((f) => (
                  <div key={`${f.date}-${f.start_time}`} data-testid="free-slot" title={`Free ${f.start_time}–${f.end_time}`}
                    className="pointer-events-none absolute inset-x-1 z-0 rounded-xl border border-emerald-200/70 bg-gradient-to-b from-emerald-50/80 to-teal-50/40"
                    style={{ top: (toMinutes(f.start_time) / 60) * HOUR_PX, height: ((toMinutes(f.end_time) - toMinutes(f.start_time)) / 60) * HOUR_PX }} />
                ))}

                {dayEvents.map((ev) => {
                  const top = (toMinutes(ev.start_time) / 60) * HOUR_PX;
                  const end = ev.end_time === '00:00' ? 1440 : toMinutes(ev.end_time);
                  const height = Math.max(18, ((end - toMinutes(ev.start_time)) / 60) * HOUR_PX - 2);
                  return (
                    <div key={ev.id} className="absolute inset-x-1.5 z-10" style={{ top, height }}>
                      <CalendarEvent item={ev} format={format} compact={height < 44} style={{ height: '100%' }} onClick={onSelect}
                        onDragStart={(e, item) => { dragged.current = item; e.dataTransfer?.setData(DRAG_MIME, item.id); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; }} />
                    </div>
                  );
                })}

                {isToday && (
                  <div data-testid="now-line" className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-fuchsia-500" style={{ top: (nowMinutes / 60) * HOUR_PX }}>
                    <span className="-ml-1 -mt-[5px] block h-2.5 w-2.5 animate-pulse rounded-full bg-fuchsia-500 shadow shadow-fuchsia-400" />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}