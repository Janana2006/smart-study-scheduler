import { useState } from 'react';
import { studySessionApi } from '../services';
import { useToast } from './useToast';
import type { ApiError, Exam, RescheduleInput, SessionActionResult, StudySession } from '../types';

/**
 * Complete / uncomplete / miss / reschedule via the API.
 * Every action returns fresh exam data (with recalculated progress) from the server,
 * which replaces local state in place - no page reload.
 */
export function useSessionActions(setExam: (exam: Exam) => void) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);

  async function run(id: number, call: () => Promise<SessionActionResult>, fallback: string) {
    setBusyId(id);
    try {
      const result = await call();
      setExam(result.exam);
      toast.success(result.message || fallback);
    } catch (e) {
      const err = e as ApiError;
      const first = Object.values(err.errors ?? {})[0]?.[0];
      toast.error(first ?? err.message);
    } finally {
      setBusyId(null);
    }
  }

  return {
    busyId,
    complete: (s: StudySession) => run(s.id, () => studySessionApi.complete(s.id), 'Session completed.'),
    uncomplete: (s: StudySession) => run(s.id, () => studySessionApi.uncomplete(s.id), 'Session marked pending.'),
    miss: (s: StudySession) => run(s.id, () => studySessionApi.miss(s.id), 'Session marked as missed.'),
    reschedule: (s: StudySession, payload: RescheduleInput) =>
      run(s.id, () => studySessionApi.reschedule(s.id, payload), 'Session rescheduled.'),
  };
}
