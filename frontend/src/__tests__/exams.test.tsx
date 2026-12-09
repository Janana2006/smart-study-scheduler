import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExamsPage from '../pages/ExamsPage';
import { examApi } from '../services';
import { makeExam, makeProgress, makeSession, renderPage } from '../test/utils';

vi.mock('../services', () => ({ examApi: { list: vi.fn() } }));

beforeEach(() => vi.clearAllMocks());

describe('Exams page', () => {
  it('shows a loading state while the API call is pending', () => {
    vi.mocked(examApi.list).mockReturnValue(new Promise(() => {}));
    renderPage(<ExamsPage />);
    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);
  });

  it('shows the empty state when the API returns no exams (no demo data)', async () => {
    vi.mocked(examApi.list).mockResolvedValue([]);
    renderPage(<ExamsPage />);
    expect(await screen.findByText('No exams yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create your first exam' })).toHaveAttribute('href', '/exams/new');
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('renders real exam data returned by the API', async () => {
    vi.mocked(examApi.list).mockResolvedValue([
      makeExam({
        name: 'Chemistry Final',
        subject: 'Chemistry',
        progress: makeProgress({ actual_progress: 62.5, expected_progress: 50, progress_status: 'Ahead', days_remaining: 12, total_lessons: 4, completed_lessons: 2 }),
        upcoming_sessions: [makeSession({ title: 'Study: Organic' })],
      }),
    ]);
    renderPage(<ExamsPage />);
    expect(await screen.findByText('Chemistry Final')).toBeInTheDocument();
    expect(screen.getByText('Chemistry')).toBeInTheDocument();
    expect(screen.getByText('Ahead')).toBeInTheDocument();
    expect(screen.getByText(/Actual 62\.5%/)).toBeInTheDocument();
    expect(screen.getByText(/Expected 50\.0%/)).toBeInTheDocument();
    expect(screen.getByText('2/4')).toBeInTheDocument();
    expect(screen.getByText(/Study: Organic/)).toBeInTheDocument();
  });

  it('shows an error message when the API fails', async () => {
    vi.mocked(examApi.list).mockRejectedValue({ status: 500, message: 'Server exploded', errors: {} });
    renderPage(<ExamsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Server exploded');
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });
});

describe('Exams page: no dashboard widgets', () => {
  it('does not show the live time header or a today progress row', async () => {
    vi.mocked(examApi.list).mockResolvedValue([makeExam({ name: 'Chemistry Final' })]);
    renderPage(<ExamsPage />);
    await screen.findByText('Chemistry Final');
    expect(screen.queryByText(/today.s work/i)).not.toBeInTheDocument();
  });
});
