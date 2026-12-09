import { useCallback, useEffect, useState } from 'react';
import { examApi } from '../services';
import type { ApiError, Exam } from '../types';

/**
 * Loads one exam (with lessons, sessions and calculated progress) from the API.
 * `reload` refreshes silently (no loading flash) so scroll position and tabs are kept.
 */
export function useExam(examId: string | undefined) {
  const [exam, setExam] = useState<Exam | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!examId) return;
    try {
      setExam(await examApi.get(examId));
      setError(null);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    setLoading(true);
    void reload();
  }, [reload]);

  return { exam, setExam, loading, error, reload };
}
