import { api } from './apiClient';
import { notifyScheduleChanged } from './calendarApi';
import type { FreeSlot } from '../types/calendar';
import type { SelfStudyActivityItem, SelfStudyProgress } from '../types/selfStudyProgress';
import type {
  SelfStudyActionResult, SelfStudyCreateResult, SelfStudyInput, SelfStudyList, SelfStudyQuery,
  SelfStudyRescheduleInput, SelfStudySummary, SelfStudyTask,
} from '../types/selfStudy';

/**
 * Self Study API. A task is one real calendar_events record: the Timetable and the Calendar show the same
 * record, so after every change they are told to reload. Nothing is kept in the browser.
 */
const done = <T,>(data: T): T => {
  notifyScheduleChanged();
  return data;
};

export const selfStudyApi = {
  async list(query: SelfStudyQuery = {}): Promise<SelfStudyList> {
    const { data } = await api.get<SelfStudyList>('/self-study', { params: query });
    return data;
  },
  async summary(): Promise<SelfStudySummary> {
    const { data } = await api.get<SelfStudySummary>('/self-study/summary');
    return data;
  },
  /** Overall progress: plan lessons and single sessions, this week, last 7 days, streak, categories. */
  async progress(): Promise<SelfStudyProgress> {
    const { data } = await api.get<SelfStudyProgress>('/self-study/progress');
    return data;
  },
  /** The progress log: what was completed, un-completed or missed, newest first. */
  async activity(limit = 8): Promise<SelfStudyActivityItem[]> {
    const { data } = await api.get<{ activity: SelfStudyActivityItem[] }>('/self-study/activity', { params: { limit } });
    return data.activity;
  },
  async upcoming(limit = 5): Promise<SelfStudyTask[]> {
    const { data } = await api.get<{ tasks: SelfStudyTask[] }>('/self-study/upcoming', { params: { limit } });
    return data.tasks;
  },
  async freeSlots(date: string, minutes = 30): Promise<FreeSlot[]> {
    const { data } = await api.get<{ free_slots: FreeSlot[] }>('/self-study/free-slots', { params: { date, minutes } });
    return data.free_slots;
  },
  async get(id: number): Promise<SelfStudyTask> {
    const { data } = await api.get<{ task: SelfStudyTask }>(`/self-study/${id}`);
    return data.task;
  },
  async create(input: SelfStudyInput): Promise<SelfStudyCreateResult> {
    const { data } = await api.post<SelfStudyCreateResult>('/self-study', input);
    return done(data);
  },
  async update(id: number, input: SelfStudyInput): Promise<{ task: SelfStudyTask; message: string }> {
    const { data } = await api.put<{ task: SelfStudyTask; message: string }>(`/self-study/${id}`, input);
    return done(data);
  },
  async remove(id: number): Promise<void> {
    await api.delete(`/self-study/${id}`);
    done(null);
  },
  async complete(id: number): Promise<SelfStudyActionResult> {
    const { data } = await api.post<SelfStudyActionResult>(`/self-study/${id}/complete`);
    return done(data);
  },
  async uncomplete(id: number): Promise<SelfStudyActionResult> {
    const { data } = await api.post<SelfStudyActionResult>(`/self-study/${id}/uncomplete`);
    return done(data);
  },
  async miss(id: number, redistribute = false): Promise<SelfStudyActionResult> {
    const { data } = await api.post<SelfStudyActionResult>(`/self-study/${id}/miss`, { redistribute });
    return done(data);
  },
  async reschedule(id: number, input: SelfStudyRescheduleInput): Promise<SelfStudyActionResult> {
    const { data } = await api.post<SelfStudyActionResult>(`/self-study/${id}/reschedule`, input);
    return done(data);
  },
};
