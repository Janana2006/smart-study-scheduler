import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout } from '../components/Layout';
import { ProjectProgressCard } from '../components/ProjectProgressCard';
import ProjectsPage from '../pages/ProjectsPage';
import { projectApi } from '../services/projectApi';
import { makeProject, makeProjectProgress, makeProjectSession } from '../test/projectUtils';
import { renderPage } from '../test/utils';
import { render } from '@testing-library/react';

vi.mock('../services/projectApi', () => ({ projectApi: { list: vi.fn() } }));
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 1, name: 'Nimal', email: 'n@x.co' }, loading: false, logout: vi.fn() }),
}));

beforeEach(() => vi.clearAllMocks());

describe('Projects page', () => {
  it('shows a loading state while the API call is pending', () => {
    vi.mocked(projectApi.list).mockReturnValue(new Promise(() => {}));
    renderPage(<ProjectsPage />);
    expect(screen.getByRole('status')).toHaveTextContent(/loading/i);
  });

  it('shows "No projects yet" when the API returns an empty list (no demo data)', async () => {
    vi.mocked(projectApi.list).mockResolvedValue([]);
    renderPage(<ProjectsPage />);
    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create your first project' })).toHaveAttribute('href', '/projects/new');
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('renders real project data: progress, deadline, days remaining and status', async () => {
    vi.mocked(projectApi.list).mockResolvedValue([
      makeProject({
        name: 'ML Thesis',
        project_type: 'Thesis',
        progress: makeProjectProgress({ actual_progress: 41.7, expected_progress: 30, progress_status: 'Ahead', days_remaining: 45, total_tasks: 6, completed_tasks: 2 }),
        upcoming_sessions: [makeProjectSession()],
      }),
    ]);
    renderPage(<ProjectsPage />);
    expect(await screen.findByText('ML Thesis')).toBeInTheDocument();
    expect(screen.getByText('Ahead')).toBeInTheDocument();
    expect(screen.getByText(/Actual 41\.7%/)).toBeInTheDocument();
    expect(screen.getByText(/Expected 30\.0%/)).toBeInTheDocument();
    expect(screen.getByText('45')).toBeInTheDocument();
    expect(screen.getByText(/Deadline/)).toBeInTheDocument();
    expect(screen.getByText('2/6')).toBeInTheDocument();
  });

  it('shows an error message when the API fails', async () => {
    vi.mocked(projectApi.list).mockRejectedValue({ status: 500, message: 'Server exploded', errors: {} });
    renderPage(<ProjectsPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Server exploded');
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });
});

describe('Project progress card', () => {
  it('renders API-calculated values', () => {
    render(
      <ProjectProgressCard
        progress={makeProjectProgress({
          actual_progress: 20, expected_progress: 50, progress_difference: -30, progress_status: 'Behind',
          total_tasks: 5, completed_tasks: 1, days_remaining: 12, completed_minutes: 90, remaining_minutes: 360,
        })}
      />,
    );
    expect(screen.getByTestId('actual-progress')).toHaveTextContent('20.0%');
    expect(screen.getByTestId('expected-progress')).toHaveTextContent('50.0%');
    expect(screen.getByTestId('progress-difference')).toHaveTextContent('-30.0%');
    expect(screen.getByText('Behind')).toBeInTheDocument();
    expect(screen.getByText('1/5')).toBeInTheDocument();
    expect(screen.getByText('6h')).toBeInTheDocument();
  });

  it('asks for tasks instead of inventing a status', () => {
    render(<ProjectProgressCard progress={makeProjectProgress()} />);
    expect(screen.getByText('No tasks yet')).toBeInTheDocument();
    expect(screen.getByText(/Add tasks to start tracking/)).toBeInTheDocument();
  });
});

describe('Navigation', () => {
  it('has Dashboard, Exams, Projects and All Tasks tabs', () => {
    renderPage(<Layout />);
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: 'Exams' })).toHaveAttribute('href', '/exams');
    expect(screen.getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
    expect(screen.getByRole('link', { name: 'All Tasks' })).toHaveAttribute('href', '/all-tasks');
  });
});
