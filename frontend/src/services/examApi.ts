import { api } from './apiClient';
import type { Exam, ExamInput, PlanResult } from '../types';

export const examApi = {
  async list(): Promise<Exam[]> {
    const { data } = await api.get<Exam[]>('/exams');
    return data;
  },
  async get(id: number | string): Promise<Exam> {
    const { data } = await api.get<Exam>(`/exams/${id}`);
    return data;
  },
  async create(payload: ExamInput): Promise<Exam> {
    const { data } = await api.post<Exam>('/exams', payload);
    return data;
  },
  async update(id: number | string, payload: ExamInput): Promise<Exam> {
    const { data } = await api.put<Exam>(`/exams/${id}`, payload);
    return data;
  },
  async remove(id: number | string): Promise<void> {
    await api.delete(`/exams/${id}`);
  },
  async generatePlan(id: number | string): Promise<{ plan: PlanResult; exam: Exam }> {
    const { data } = await api.post<{ plan: PlanResult; exam: Exam }>(`/exams/${id}/generate-study-plan`);
    return data;
  },
};
