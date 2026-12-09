import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectTasksPage from '../pages/ProjectTasksPage';
import { projectApi, projectTaskApi } from '../services/projectApi';
import { makeProject, makeProjectProgress, makeTask } from '../test/projectUtils';
import { renderPage } from '../test/utils';

vi.mock('../services/projectApi', () => ({
  projectApi: { get: vi.fn() },
  projectTaskApi: { create: vi.fn(), update: vi.fn(), remove: vi.fn(), complete: vi.fn(), uncomplete: vi.fn(), miss: vi.fn(), reschedule: vi.fn() },
  projectSessionApi: { today: vi.fn(), complete: vi.fn(), uncomplete: vi.fn() },
}));

const open = makeTask({ id: 5, title: 'Write methodology', status: 'Not started' });
const done = makeTask({ id: 6, title: 'Collect data', status: 'Completed', completed_minutes: 120, progress_percent: 100 });
const project = makeProject({
  progress: makeProjectProgress({ total_tasks: 2, completed_tasks: 1, actual_progress: 50, progress_status: 'On Track' }),
  tasks: [open, done],
});

const ok = (task = open) => ({ message: 'Done.', task, project });
const show = () => renderPage(<ProjectTasksPage />, { path: '/projects/:projectId/tasks', route: '/projects/1/tasks' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(projectApi.get).mockResolvedValue(project);
});

describe('Project tasks page (real API calls)', () => {
  it('lists tasks from the API', async () => {
    show();
    expect(await screen.findByText('Write methodology')).toBeInTheDocument();
    expect(screen.getByText('Collect data')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 tasks completed')).toBeInTheDocument();
  });

  it('checking a task calls the complete endpoint and shows a toast', async () => {
    vi.mocked(projectTaskApi.complete).mockResolvedValue(ok());
    show();
    fireEvent.click(await screen.findByLabelText('Mark Write methodology complete'));
    await waitFor(() => expect(projectTaskApi.complete).toHaveBeenCalledWith(5));
    expect(await screen.findByText('Done.')).toBeInTheDocument();
  });

  it('unchecking a completed task calls the uncomplete endpoint', async () => {
    vi.mocked(projectTaskApi.uncomplete).mockResolvedValue(ok(done));
    show();
    fireEvent.click(await screen.findByLabelText('Mark Collect data complete'));
    await waitFor(() => expect(projectTaskApi.uncomplete).toHaveBeenCalledWith(6));
  });

  it('Miss calls the miss endpoint', async () => {
    vi.mocked(projectTaskApi.miss).mockResolvedValue(ok());
    show();
    await screen.findByText('Write methodology');
    fireEvent.click(screen.getByRole('button', { name: 'Miss' }));
    await waitFor(() => expect(projectTaskApi.miss).toHaveBeenCalledWith(5));
  });

  it('Reschedule calls the reschedule endpoint with the new due date', async () => {
    vi.mocked(projectTaskApi.reschedule).mockResolvedValue(ok());
    show();
    await screen.findByText('Write methodology');
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }));
    fireEvent.change(screen.getByLabelText('New due date'), { target: { value: '2099-02-15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save date' }));
    await waitFor(() => expect(projectTaskApi.reschedule).toHaveBeenCalledWith(5, '2099-02-15'));
  });

  it('adds a task through the API', async () => {
    vi.mocked(projectTaskApi.create).mockResolvedValue(open);
    show();
    await screen.findByText('Write methodology');
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Draft chapter 1' } });
    fireEvent.change(screen.getByLabelText(/Estimated minutes/), { target: { value: '90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() =>
      expect(projectTaskApi.create).toHaveBeenCalledWith(1, expect.objectContaining({ title: 'Draft chapter 1', estimated_minutes: 90, priority: 'Medium' })),
    );
  });

  it('deletes only after confirmation', async () => {
    vi.mocked(projectTaskApi.remove).mockResolvedValue(undefined);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    show();
    await screen.findByText('Write methodology');
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    expect(projectTaskApi.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    await waitFor(() => expect(projectTaskApi.remove).toHaveBeenCalledWith(5));
    confirm.mockRestore();
  });

  it('shows an error toast when an action fails', async () => {
    vi.mocked(projectTaskApi.complete).mockRejectedValue({ status: 500, message: 'Could not complete task', errors: {} });
    show();
    fireEvent.click(await screen.findByLabelText('Mark Write methodology complete'));
    expect(await screen.findByText('Could not complete task')).toBeInTheDocument();
  });

  it('shows an empty state (no demo tasks) when the project has none', async () => {
    vi.mocked(projectApi.get).mockResolvedValue(makeProject({ tasks: [] }));
    show();
    expect(await screen.findByText('No tasks yet')).toBeInTheDocument();
  });
});
