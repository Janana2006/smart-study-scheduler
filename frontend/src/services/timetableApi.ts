import { api } from './apiClient';
import { notifyScheduleChanged } from './calendarApi';
import type {
  EntryRescheduleInput, EntryUpdateInput, ManualTaskInput, ManualTaskResult, TimetableActionResult, TimetableDay,
} from '../types/timetable';

/**
 * The Timetable API. {entry} is the calendar item id (study-12, project-5, event-9): the Timetable and the
 * Calendar read and change the very same database records, so nothing is stored in the browser.
 */
const done = <T,>(data: T): T => {
  notifyScheduleChanged(); // the Calendar / dashboard header / Timetable reload themselves
  return data;
};

export const timetableApi = {
  async day(date: string): Promise<TimetableDay> {
    const { data } = await api.get<TimetableDay>('/timetable/day', { params: { date } });
    return data;
  },
  async createManual(input: ManualTaskInput): Promise<ManualTaskResult> {
    const { data } = await api.post<ManualTaskResult>('/timetable/manual', input);
    return done(data);
  },
  async update(entryId: string, input: EntryUpdateInput): Promise<{ entry: TimetableActionResult['entry']; message: string }> {
    const { data } = await api.put(`/timetable/${entryId}`, input);
    return done(data);
  },
  async complete(entryId: string): Promise<TimetableActionResult> {
    const { data } = await api.post<TimetableActionResult>(`/timetable/${entryId}/complete`);
    return done(data);
  },
  async uncomplete(entryId: string): Promise<TimetableActionResult> {
    const { data } = await api.post<TimetableActionResult>(`/timetable/${entryId}/uncomplete`);
    return done(data);
  },
  async miss(entryId: string, redistribute = false): Promise<TimetableActionResult> {
    const { data } = await api.post<TimetableActionResult>(`/timetable/${entryId}/miss`, { redistribute });
    return done(data);
  },
  async reschedule(entryId: string, input: EntryRescheduleInput): Promise<TimetableActionResult> {
    const { data } = await api.post<TimetableActionResult>(`/timetable/${entryId}/reschedule`, input);
    return done(data);
  },
};
