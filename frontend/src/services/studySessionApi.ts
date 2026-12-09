import { api } from './apiClient';
import type { RescheduleInput, SessionActionResult, StudySession } from '../types';

export const studySessionApi = {
  async list(examId: number | string): Promise<StudySession[]> {
    const { data } = await api.get<StudySession[]>(`/exams/${examId}/study-sessions`);
    return data;
  },
  async today(examId: number | string): Promise<{ date: string; sessions: StudySession[] }> {
    const { data } = await api.get<{ date: string; sessions: StudySession[] }>(`/exams/${examId}/today`);
    return data;
  },
  async complete(id: number): Promise<SessionActionResult> {
    const { data } = await api.post<SessionActionResult>(`/study-sessions/${id}/complete`);
    return data;
  },
  async uncomplete(id: number): Promise<SessionActionResult> {
    const { data } = await api.post<SessionActionResult>(`/study-sessions/${id}/uncomplete`);
    return data;
  },
  /** With redistribute the missed work is also moved to the next free slot. */
  async miss(id: number, redistribute = false): Promise<SessionActionResult> {
    const { data } = await api.post<SessionActionResult>(`/study-sessions/${id}/miss`, redistribute ? { redistribute: true } : undefined);
    return data;
  },
  async reschedule(id: number, payload: RescheduleInput): Promise<SessionActionResult> {
    const { data } = await api.post<SessionActionResult>(`/study-sessions/${id}/reschedule`, payload);
    return data;
  },
};
