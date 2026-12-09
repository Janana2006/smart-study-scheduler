import { useCallback, useEffect, useState } from 'react';
import { projectApi } from '../services/projectApi';
import type { ApiError } from '../types';
import type { Project } from '../types/project';

/** Loads one project (tasks, sessions and calculated progress) from the API. `reload` refreshes silently. */
export function useProject(projectId: string | undefined) {
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!projectId) return;
    try {
      setProject(await projectApi.get(projectId));
      setError(null);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setLoading(true);
    void reload();
  }, [reload]);

  return { project, setProject, loading, error, reload };
}
