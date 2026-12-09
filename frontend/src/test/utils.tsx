import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../hooks/useToast';
import type { Exam, Progress, StudySession } from '../types';

/** Builders for API-shaped responses used inside tests only. The app itself contains no sample data. */
export function makeProgress(over: Partial<Progress> = {}): Progress {
  return {
    actual_progress: 0, expected_progress: 0, progress_difference: 0, progress_status: null,
    total_estimated_minutes: 0, completed_minutes: 0, remaining_minutes: 0,
    total_lessons: 0, completed_lessons: 0, remaining_lessons: 0, days_remaining: 0,
    total_sessions: 0, completed_sessions: 0, pending_sessions: 0, missed_sessions: 0,
    overload_warning: false, overload_message: null, ...over,
  };
}

export function makeSession(over: Partial<StudySession> = {}): StudySession {
  return {
    id: 1, exam_id: 1, lesson_id: 1, lesson: { id: 1, title: 'Mechanics' }, title: 'Study: Mechanics',
    type: 'Study', scheduled_date: '2099-01-10', start_time: '09:00', end_time: '10:00',
    estimated_minutes: 60, status: 'Pending', completed_at: null, ...over,
  };
}

export function makeExam(over: Partial<Exam> = {}): Exam {
  return {
    id: 1, name: 'Physics Final', subject: 'Physics', exam_date: '2099-02-01', exam_time: null,
    study_start_date: '2099-01-01', final_revision_days: 3, daily_max_study_hours: 4,
    progress: makeProgress(), upcoming_sessions: [], missed_sessions: [], lessons: [], study_sessions: [], ...over,
  };
}

export function renderPage(ui: ReactElement, opts: { path?: string; route?: string } = {}) {
  const route = opts.route ?? '/';
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route path={opts.path ?? '*'} element={ui} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}
