import { TimeGrid } from './TimeGrid';
import type { CalendarItem, FreeSlot } from '../../types/calendar';
import type { ClockFormat } from '../../utils/time';

export function weekDays(anchor: string): string[] {
  const d = new Date(`${anchor}T12:00:00Z`);
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(monday);
    x.setUTCDate(monday.getUTCDate() + i);
    return x.toISOString().slice(0, 10);
  });
}

export function WeeklyCalendar(props: {
  anchor: string; events: CalendarItem[]; freeSlots: FreeSlot[]; showFree: boolean;
  format: ClockFormat; today: string; nowMinutes: number;
  onSlotClick: (date: string, time: string, at: { x: number; y: number }) => void; onPastSlotClick?: (date: string, time: string) => void; onSelect: (i: CalendarItem) => void;
  onDropItem: (i: CalendarItem, date: string, start: string) => void;
}) {
  const { anchor, ...rest } = props;
  return <TimeGrid days={weekDays(anchor)} {...rest} />;
}