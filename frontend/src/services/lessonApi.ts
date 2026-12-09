import { api } from './apiClient';
import type { Exam, Lesson, LessonInput } from '../types';

export const lessonApi = {
  async list(examId: number | string): Promise<Lesson[]> {
    const { data } = await api.get<Lesson[]>(`/exams/${examId}/lessons`);
    return data;
  },
  async create(examId: number | string, payload: LessonInput): Promise<Lesson> {
    const { data } = await api.post<Lesson>(`/exams/${examId}/lessons`, payload);
    return data;
  },
  async update(id: number, payload: LessonInput): Promise<Lesson> {
    const { data } = await api.put<Lesson>(`/lessons/${id}`, payload);
    return data;
  },
  async remove(id: number): Promise<void> {
    await api.delete(`/lessons/${id}`);
  },
  async complete(id: number): Promise<{ lesson: Lesson; exam: Exam }> {
    const { data } = await api.post<{ lesson: Lesson; exam: Exam }>(`/lessons/${id}/complete`);
    return data;
  },
};
