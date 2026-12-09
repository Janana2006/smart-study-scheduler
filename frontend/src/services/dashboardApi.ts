import { api } from './apiClient';
import type { Dashboard, DashboardToday, DeadlineItem, FocusItem, MissedItem, OverallProgress } from '../types/dashboard';
import type { TimetableEntry } from '../types/timetable';

/** The Dashboard is read-only: every call only reads the user's real records. */
export const dashboardApi = {
  async get(): Promise<Dashboard> {
    const { data } = await api.get<Dashboard>('/dashboard');
    return data;
  },
  async today(): Promise<{ today: DashboardToday; today_timetable: TimetableEntry[]; focus_items: FocusItem[] }> {
    const { data } = await api.get('/dashboard/today');
    return data;
  },
  async progress(): Promise<OverallProgress> {
    const { data } = await api.get<{ overall_progress: OverallProgress }>('/dashboard/progress');
    return data.overall_progress;
  },
  async deadlines(): Promise<DeadlineItem[]> {
    const { data } = await api.get<{ upcoming_deadlines: DeadlineItem[] }>('/dashboard/deadlines');
    return data.upcoming_deadlines;
  },
  async missed(): Promise<MissedItem[]> {
    const { data } = await api.get<{ missed_items: MissedItem[] }>('/dashboard/missed');
    return data.missed_items;
  },
};
