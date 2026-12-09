import { beforeEach, describe, expect, it, vi } from 'vitest';
import { projectApi, projectSessionApi, projectTaskApi } from '../services/projectApi';
import { api } from '../services/apiClient';

vi.mock('../services/apiClient', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

const reply = (data: unknown = {}) => ({ data });

beforeEach(() => {
  vi.clearAllMocks();
  for (const m of ['get', 'post', 'put', 'delete'] as const) vi.mocked(api[m]).mockResolvedValue(reply());
});

describe('project API layer talks to the Laravel endpoints', () => {
  it('projects CRUD + plan + progress', async () => {
    await projectApi.list();
    await projectApi.get(3);
    await projectApi.create({ name: 'x' } as never);
    await projectApi.update(3, { name: 'y' } as never);
    await projectApi.remove(3);
    await projectApi.generatePlan(3);
    await projectApi.progress(3);

    expect(api.get).toHaveBeenCalledWith('/projects');
    expect(api.get).toHaveBeenCalledWith('/projects/3');
    expect(api.post).toHaveBeenCalledWith('/projects', { name: 'x' });
    expect(api.put).toHaveBeenCalledWith('/projects/3', { name: 'y' });
    expect(api.delete).toHaveBeenCalledWith('/projects/3');
    expect(api.post).toHaveBeenCalledWith('/projects/3/generate-plan');
    expect(api.get).toHaveBeenCalledWith('/projects/3/progress');
  });

  it('tasks endpoints', async () => {
    await projectTaskApi.list(3);
    await projectTaskApi.create(3, { title: 't' } as never);
    await projectTaskApi.update(9, { title: 'u' } as never);
    await projectTaskApi.remove(9);
    await projectTaskApi.complete(9);
    await projectTaskApi.uncomplete(9);
    await projectTaskApi.miss(9);
    await projectTaskApi.reschedule(9, '2099-01-01');

    expect(api.get).toHaveBeenCalledWith('/projects/3/tasks');
    expect(api.post).toHaveBeenCalledWith('/projects/3/tasks', { title: 't' });
    expect(api.put).toHaveBeenCalledWith('/project-tasks/9', { title: 'u' });
    expect(api.delete).toHaveBeenCalledWith('/project-tasks/9');
    expect(api.post).toHaveBeenCalledWith('/project-tasks/9/complete');
    expect(api.post).toHaveBeenCalledWith('/project-tasks/9/uncomplete');
    expect(api.post).toHaveBeenCalledWith('/project-tasks/9/miss');
    expect(api.post).toHaveBeenCalledWith('/project-tasks/9/reschedule', { due_date: '2099-01-01' });
  });

  it('session endpoints', async () => {
    await projectSessionApi.today(3);
    await projectSessionApi.complete(4);
    await projectSessionApi.uncomplete(4);

    expect(api.get).toHaveBeenCalledWith('/projects/3/today');
    expect(api.post).toHaveBeenCalledWith('/project-sessions/4/complete');
    expect(api.post).toHaveBeenCalledWith('/project-sessions/4/uncomplete');
  });

  it('returns the response body, never fallback data', async () => {
    vi.mocked(api.get).mockResolvedValueOnce(reply([]));
    expect(await projectApi.list()).toEqual([]);
  });
});
