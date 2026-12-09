import { api } from './apiClient';

/** Fired when the server automatically missed and moved work, so the Timetable reloads itself. */
export const AUTO_MISSED_EVENT = 'examtrack:auto-missed';

export interface AutoMissItem {
  title: string;
  status: 'moved' | 'missed';
  from: string; // YYYY-MM-DD HH:mm
  to: string | null; // YYYY-MM-DD HH:mm
  note: string | null;
}

export interface AutoMissSummary {
  missed: number;
  moved: number;
  unplaced: number;
  items: AutoMissItem[];
}

/** "2 tasks were not completed in time and were moved to free slots." */
export function describeAutoMiss(s: AutoMissSummary): string {
  const n = (count: number) => `${count} ${count === 1 ? 'task was' : 'tasks were'}`;
  const parts: string[] = [];
  if (s.moved > 0) parts.push(`${n(s.moved)} not completed in time and moved to a free slot.`);
  if (s.unplaced > 0) parts.push(`${n(s.unplaced)} marked as missed (no free slot, or locked). Use Rebalance on the Calendar to retry.`);
  return parts.join(' ');
}

export const scheduleApi = {
  /** Marks work that is still open 10 minutes after it ended as missed and moves it to the next free slot. */
  async autoMiss(): Promise<AutoMissSummary> {
    const { data } = await api.post<AutoMissSummary>('/schedule/auto-miss');
    return data;
  },
};
