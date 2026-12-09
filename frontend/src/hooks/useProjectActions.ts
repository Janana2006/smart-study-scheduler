import { useState } from 'react';
import { projectSessionApi, projectTaskApi } from '../services/projectApi';
import { useToast } from './useToast';
import type { ApiError } from '../types';
import type { Project, ProjectSession, ProjectTask } from '../types/project';

/**
 * Task actions (complete / uncomplete / miss / reschedule) and session actions via the API.
 * Each response carries the recalculated project, which replaces local state in place.
 */
export function useProjectActions(setProject: (project: Project) => void) {
  const toast = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  async function run(key: string, call: () => Promise<{ message: string; project: Project }>, fallback: string) {
    setBusyKey(key);
    try {
      const result = await call();
      setProject(result.project);
      toast.success(result.message || fallback);
    } catch (e) {
      const err = e as ApiError;
      toast.error(Object.values(err.errors ?? {})[0]?.[0] ?? err.message);
    } finally {
      setBusyKey(null);
    }
  }

  return {
    busyKey,
    completeTask: (t: ProjectTask) => run(`task-${t.id}`, () => projectTaskApi.complete(t.id), 'Task completed.'),
    uncompleteTask: (t: ProjectTask) => run(`task-${t.id}`, () => projectTaskApi.uncomplete(t.id), 'Task reopened.'),
    missTask: (t: ProjectTask) => run(`task-${t.id}`, () => projectTaskApi.miss(t.id), 'Task marked as missed.'),
    rescheduleTask: (t: ProjectTask, dueDate: string) =>
      run(`task-${t.id}`, () => projectTaskApi.reschedule(t.id, dueDate), 'Task rescheduled.'),
    completeSession: (s: ProjectSession) => run(`session-${s.id}`, () => projectSessionApi.complete(s.id), 'Session completed.'),
    uncompleteSession: (s: ProjectSession) => run(`session-${s.id}`, () => projectSessionApi.uncomplete(s.id), 'Session marked pending.'),
  };
}
