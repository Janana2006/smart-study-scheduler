import { api } from './apiClient';
import type { RescheduleInput, User } from '../types';
import type {
  CalendarPayload, DailyWorkload, DashboardNow, EventInput, EventResult, FreeSlot, RescheduleSummaryData, UserSettings,
} from '../types/calendar';
import type { CalendarItem } from '../types/calendar';

/** Fired after anything that changes the schedule, so the dashboard header and calendar refresh themselves. */
export const SCHEDULE_CHANGED_EVENT = 'examtrack:schedule-changed';
export const notifyScheduleChanged = () => window.dispatchEvent(new Event(SCHEDULE_CHANGED_EVENT));

export interface CalendarQuery {
  start?: string; end?: string; type?: string; status?: string; source_type?: string;
  exam_id?: number; project_id?: number; include_sleep?: boolean; include_free_slots?: boolean; include_fixed_events?: boolean;
}

const done = <T,>(data: T): T => {
  notifyScheduleChanged();
  return data;
};

export const calendarApi = {
  async get(params: CalendarQuery): Promise<CalendarPayload> {
    const { data } = await api.get<CalendarPayload>('/calendar', { params });
    return data;
  },
  async upcoming(limit = 15): Promise<CalendarItem[]> {
    const { data } = await api.get<{ events: CalendarItem[] }>('/calendar/upcoming', { params: { limit } });
    return data.events;
  },
  async freeSlots(params: { date?: string; start?: string; end?: string; minutes?: number }): Promise<FreeSlot[]> {
    const { data } = await api.get<{ free_slots: FreeSlot[] }>('/calendar/free-slots', { params });
    return data.free_slots;
  },
  async dailyWorkload(params: { date?: string; start?: string; end?: string }): Promise<DailyWorkload[]> {
    const { data } = await api.get<{ days: DailyWorkload[] }>('/calendar/daily-workload', { params });
    return data.days;
  },
  async createEvent(input: EventInput): Promise<EventResult> {
    const { data } = await api.post<EventResult>('/calendar/events', input);
    return data.dry_run || data.cancelled ? data : done(data);
  },
  async updateEvent(id: number, input: Partial<EventInput>): Promise<EventResult> {
    const { data } = await api.put<EventResult>(`/calendar/events/${id}`, input);
    return done(data);
  },
  async deleteEvent(id: number): Promise<void> {
    await api.delete(`/calendar/events/${id}`);
    done(null);
  },
  async resolveConflicts(id: number, strategy: 'move' | 'keep'): Promise<{ summary: RescheduleSummaryData | null; message: string }> {
    const { data } = await api.post(`/calendar/events/${id}/resolve-conflicts`, { strategy });
    return done(data);
  },
  async lock(source: CalendarItem['source'], id: number): Promise<void> {
    await api.post(`${lockPath(source, id)}/lock`);
    done(null);
  },
  async unlock(source: CalendarItem['source'], id: number): Promise<void> {
    await api.post(`${lockPath(source, id)}/unlock`);
    done(null);
  },
  async rescheduleSession(source: 'study_session' | 'project_session', id: number, payload: RescheduleInput): Promise<void> {
    const path = source === 'study_session' ? `/study-sessions/${id}/reschedule` : `/project-sessions/${id}/reschedule`;
    await api.post(path, payload);
    done(null);
  },
  async rebalance(): Promise<{ summary: RescheduleSummaryData; message: string }> {
    const { data } = await api.post('/calendar/rebalance', {});
    return done(data);
  },
  async now(): Promise<DashboardNow> {
    const { data } = await api.get<DashboardNow>('/dashboard/now');
    return data;
  },
  async saveSettings(settings: Partial<UserSettings>): Promise<User> {
    const { data } = await api.put<{ user: User }>('/user/settings', settings);
    notifyScheduleChanged(); // the dashboard header re-reads the timezone / clock format
    return data.user;
  },
};

function lockPath(source: CalendarItem['source'], id: number): string {
  if (source === 'study_session') return `/study-sessions/${id}`;
  if (source === 'project_session') return `/project-sessions/${id}`;
  return `/calendar/events/${id}`;
}
