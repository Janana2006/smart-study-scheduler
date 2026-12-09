import { api } from './apiClient';
import { notifyScheduleChanged } from './calendarApi';
import type { SelfStudyTask } from '../types/selfStudy';
import type { SelfStudyDay } from '../types/selfStudyProgress';
import type { LessonInput, PlanInput, PlanResult, SelfStudyPlan } from '../types/selfStudyPlan';

/**
 * Self-study plans: a goal with an end date, hours per day and lessons. The server turns the lessons into sessions
 * (real calendar_events records), so after every change the Calendar and Timetable are told to reload.
 */
const done = <T,>(data: T): T => {
  notifyScheduleChanged();
  return data;
};

export const selfStudyPlanApi = {
  async list(): Promise<SelfStudyPlan[]> {
    const { data } = await api.get<{ plans: SelfStudyPlan[] }>('/self-study/plans');
    return data.plans;
  },
  /** The plan, its scheduled sessions and what was studied on each of the last 14 days. */
  async get(id: number): Promise<{ plan: SelfStudyPlan; sessions: SelfStudyTask[]; history?: SelfStudyDay[] }> {
    const { data } = await api.get<{ plan: SelfStudyPlan; sessions: SelfStudyTask[]; history?: SelfStudyDay[] }>(`/self-study/plans/${id}`);
    return data;
  },
  async progress(id: number): Promise<{ plan: SelfStudyPlan; history: SelfStudyDay[]; streak_days: number }> {
    const { data } = await api.get<{ plan: SelfStudyPlan; history: SelfStudyDay[]; streak_days: number }>(`/self-study/plans/${id}/progress`);
    return data;
  },
  async create(input: PlanInput): Promise<PlanResult> {
    const { data } = await api.post<PlanResult>('/self-study/plans', input);
    return done(data);
  },
  async update(id: number, input: PlanInput): Promise<PlanResult> {
    const { data } = await api.put<PlanResult>(`/self-study/plans/${id}`, input);
    return done(data);
  },
  async remove(id: number): Promise<void> {
    await api.delete(`/self-study/plans/${id}`);
    done(null);
  },
  async generate(id: number): Promise<PlanResult> {
    const { data } = await api.post<PlanResult>(`/self-study/plans/${id}/generate`);
    return done(data);
  },
  async addLesson(planId: number, input: LessonInput): Promise<PlanResult> {
    const { data } = await api.post<PlanResult>(`/self-study/plans/${planId}/lessons`, input);
    return done(data);
  },
  async updateLesson(planId: number, lessonId: number, input: LessonInput): Promise<PlanResult> {
    const { data } = await api.put<PlanResult>(`/self-study/plans/${planId}/lessons/${lessonId}`, input);
    return done(data);
  },
  async deleteLesson(planId: number, lessonId: number): Promise<PlanResult> {
    const { data } = await api.delete<PlanResult>(`/self-study/plans/${planId}/lessons/${lessonId}`);
    return done(data);
  },
};
