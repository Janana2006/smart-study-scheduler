import { api } from './apiClient';
import type {
  Project,
  ProjectInput,
  ProjectPlanResult,
  ProjectProgress,
  ProjectSession,
  ProjectSessionActionResult,
  ProjectTask,
  ProjectTaskActionResult,
  ProjectTaskInput,
} from '../types/project';

export const projectApi = {
  async list(): Promise<Project[]> {
    const { data } = await api.get<Project[]>('/projects');
    return data;
  },
  async get(id: number | string): Promise<Project> {
    const { data } = await api.get<Project>(`/projects/${id}`);
    return data;
  },
  async create(payload: ProjectInput): Promise<Project> {
    const { data } = await api.post<Project>('/projects', payload);
    return data;
  },
  async update(id: number | string, payload: ProjectInput): Promise<Project> {
    const { data } = await api.put<Project>(`/projects/${id}`, payload);
    return data;
  },
  async remove(id: number | string): Promise<void> {
    await api.delete(`/projects/${id}`);
  },
  async generatePlan(id: number | string): Promise<{ plan: ProjectPlanResult; project: Project }> {
    const { data } = await api.post<{ plan: ProjectPlanResult; project: Project }>(`/projects/${id}/generate-plan`);
    return data;
  },
  async progress(id: number | string): Promise<ProjectProgress> {
    const { data } = await api.get<ProjectProgress>(`/projects/${id}/progress`);
    return data;
  },
};

export const projectTaskApi = {
  async list(projectId: number | string): Promise<ProjectTask[]> {
    const { data } = await api.get<ProjectTask[]>(`/projects/${projectId}/tasks`);
    return data;
  },
  async create(projectId: number | string, payload: ProjectTaskInput): Promise<ProjectTask> {
    const { data } = await api.post<ProjectTask>(`/projects/${projectId}/tasks`, payload);
    return data;
  },
  async update(id: number, payload: ProjectTaskInput): Promise<ProjectTask> {
    const { data } = await api.put<ProjectTask>(`/project-tasks/${id}`, payload);
    return data;
  },
  async remove(id: number): Promise<void> {
    await api.delete(`/project-tasks/${id}`);
  },
  async complete(id: number): Promise<ProjectTaskActionResult> {
    const { data } = await api.post<ProjectTaskActionResult>(`/project-tasks/${id}/complete`);
    return data;
  },
  async uncomplete(id: number): Promise<ProjectTaskActionResult> {
    const { data } = await api.post<ProjectTaskActionResult>(`/project-tasks/${id}/uncomplete`);
    return data;
  },
  async miss(id: number): Promise<ProjectTaskActionResult> {
    const { data } = await api.post<ProjectTaskActionResult>(`/project-tasks/${id}/miss`);
    return data;
  },
  async reschedule(id: number, dueDate: string): Promise<ProjectTaskActionResult> {
    const { data } = await api.post<ProjectTaskActionResult>(`/project-tasks/${id}/reschedule`, { due_date: dueDate });
    return data;
  },
};

export const projectSessionApi = {
  async list(projectId: number | string): Promise<ProjectSession[]> {
    const { data } = await api.get<ProjectSession[]>(`/projects/${projectId}/sessions`);
    return data;
  },
  async today(projectId: number | string): Promise<{ date: string; sessions: ProjectSession[] }> {
    const { data } = await api.get<{ date: string; sessions: ProjectSession[] }>(`/projects/${projectId}/today`);
    return data;
  },
  async complete(id: number): Promise<ProjectSessionActionResult> {
    const { data } = await api.post<ProjectSessionActionResult>(`/project-sessions/${id}/complete`);
    return data;
  },
  async uncomplete(id: number): Promise<ProjectSessionActionResult> {
    const { data } = await api.post<ProjectSessionActionResult>(`/project-sessions/${id}/uncomplete`);
    return data;
  },
};
