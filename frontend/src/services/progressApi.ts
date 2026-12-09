import { api } from './apiClient';
import type { Progress } from '../types';

export const progressApi = {
  async get(examId: number | string): Promise<Progress> {
    const { data } = await api.get<Progress>(`/exams/${examId}/progress`);
    return data;
  },
};
