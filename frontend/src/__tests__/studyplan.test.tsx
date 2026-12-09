import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StudyPlanPage from '../pages/StudyPlanPage';
import { examApi, studySessionApi } from '../services';
import { makeExam, makeProgress, makeSession, renderPage } from '../test/utils';

vi.mock('../services', () => ({
  examApi: { get: vi.fn(), generatePlan: vi.fn() },
  studySessionApi: { complete: vi.fn(), uncomplete: vi.fn(), miss: vi.fn(), reschedule: vi.fn(), today: vi.fn() },
}));

const pending = makeSession({ id: 5, title: 'Study: Mechanics', status: 'Pending' });
const done = makeSession({ id: 6, title: 'Study: Optics', status: 'Completed', scheduled_date: '2099-01-11' });
const exam = makeExam({
  progress: makeProgress({ total_lessons: 2, actual_progress: 25, progress_status: 'On Track' }),
  study_sessions: [pending, done],
});

function ok(session = pending) {
  return { message: 'Done.', session, exam };
}

function show() {
  return renderPage(<StudyPlanPage />, { path: '/exams/:examId/study-plan', route: '/exams/1/study-plan' });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(examApi.get).mockResolvedValue(exam);
});

describe('Study plan page', () => {
  it('groups sessions by date from the API', async () => {
    show();
    expect(await screen.findByText('Study: Mechanics')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(2);
  });

  it('checking a pending session calls the complete endpoint', async () => {
    vi.mocked(studySessionApi.complete).mockResolvedValue(ok());
    show();
    fireEvent.click(await screen.findByLabelText('Mark Study: Mechanics complete'));
    await waitFor(() => expect(studySessionApi.complete).toHaveBeenCalledWith(5));
    expect(await screen.findByText('Done.')).toBeInTheDocument(); // success toast
  });

  it('unchecking a completed session calls the uncomplete endpoint', async () => {
    vi.mocked(studySessionApi.uncomplete).mockResolvedValue(ok(done));
    show();
    fireEvent.click(await screen.findByLabelText('Mark Study: Optics complete'));
    await waitFor(() => expect(studySessionApi.uncomplete).toHaveBeenCalledWith(6));
  });

  it('the Miss button calls the miss endpoint', async () => {
    vi.mocked(studySessionApi.miss).mockResolvedValue(ok());
    show();
    await screen.findByText('Study: Mechanics');
    fireEvent.click(screen.getByRole('button', { name: 'Miss' }));
    await waitFor(() => expect(studySessionApi.miss).toHaveBeenCalledWith(5));
  });

  it('rescheduling calls the reschedule endpoint with the new slot', async () => {
    vi.mocked(studySessionApi.reschedule).mockResolvedValue(ok());
    show();
    await screen.findByText('Study: Mechanics');
    fireEvent.click(screen.getAllByRole('button', { name: 'Reschedule' })[0]);
    fireEvent.change(screen.getByLabelText('New date'), { target: { value: '2099-01-20' } });
    fireEvent.change(screen.getByLabelText('Start time'), { target: { value: '14:00' } });
    fireEvent.change(screen.getByLabelText('End time'), { target: { value: '15:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save new time' }));
    await waitFor(() =>
      expect(studySessionApi.reschedule).toHaveBeenCalledWith(5, { scheduled_date: '2099-01-20', start_time: '14:00', end_time: '15:00' }),
    );
  });

  it('shows an error toast when an action fails', async () => {
    vi.mocked(studySessionApi.complete).mockRejectedValue({ status: 500, message: 'Could not complete session', errors: {} });
    show();
    fireEvent.click(await screen.findByLabelText('Mark Study: Mechanics complete'));
    expect(await screen.findByText('Could not complete session')).toBeInTheDocument();
  });

  it('shows a loading state, then an error if the exam cannot load', async () => {
    vi.mocked(examApi.get).mockRejectedValue({ status: 500, message: 'Cannot load exam', errors: {} });
    show();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByText('Cannot load exam')).toBeInTheDocument();
  });

  it('shows an empty state (no demo sessions) when there is no plan', async () => {
    vi.mocked(examApi.get).mockResolvedValue(makeExam({ study_sessions: [] }));
    show();
    expect(await screen.findByText('No study plan yet')).toBeInTheDocument();
  });
});
