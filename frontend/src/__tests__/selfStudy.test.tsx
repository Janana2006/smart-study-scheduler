import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Layout } from '../components/Layout';
import SelfStudyPage from '../pages/SelfStudyPage';
import { examApi } from '../services';
import { projectApi } from '../services/projectApi';
import { selfStudyApi } from '../services/selfStudyApi';
import { selfStudyPlanApi } from '../services/selfStudyPlanApi';
import { renderPage } from '../test/utils';
import type { SelfStudySummary, SelfStudyTask } from '../types/selfStudy';

vi.mock('../services', () => ({ examApi: { list: vi.fn() }, calendarApi: {} }));
vi.mock('../services/projectApi', () => ({ projectApi: { list: vi.fn() }, projectTaskApi: { list: vi.fn() } }));
vi.mock('../services/lessonApi', () => ({ lessonApi: { list: vi.fn() } }));
vi.mock('../services/selfStudyApi', () => ({
  selfStudyApi: { list: vi.fn(), progress: vi.fn(), activity: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), complete: vi.fn(), uncomplete: vi.fn(), miss: vi.fn(), reschedule: vi.fn() },
}));
vi.mock('../services/selfStudyPlanApi', () => ({
  selfStudyPlanApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), generate: vi.fn(), addLesson: vi.fn(), updateLesson: vi.fn(), deleteLesson: vi.fn() },
}));
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 1, name: 'Nimal', email: 'n@x.co', timezone: 'UTC', clock_format: '12h' }, loading: false, logout: vi.fn(), updateUser: vi.fn() }),
}));

const open = { can_complete: true, can_uncomplete: false, can_miss: true, can_reschedule: true, can_edit: true, can_delete: true };

function makeTask(over: Partial<SelfStudyTask> = {}): SelfStudyTask {
  return {
    id: 1, entry_id: 'event-1', title: 'Learn Rust', description: 'Chapter 4', notes: 'Chapter 4', event_type: 'self_study', label: 'SELF STUDY',
    study_category: 'Coding practice', origin: 'MANUAL', generation_type: 'manual', date: '2026-12-08', start_time: '15:00', end_time: '16:00',
    start_at: '2026-12-08 15:00', end_at: '2026-12-08 16:00', estimated_minutes: 60, completed_minutes: 0, progress_percent: 0,
    status: 'Pending', priority: 'High', is_fixed: false, is_locked: false, completed_at: null, reschedule_reason: null, original: null,
    rescheduled_from_id: null, linked: false, exam: null, lesson: null, project: null, project_task: null, plan: null, plan_lesson: null, has_conflict: false, conflicts_with: [],
    actions: open, ...over,
  };
}

function makeSummary(over: Partial<SelfStudySummary> = {}): SelfStudySummary {
  return {
    total_tasks: 3, pending_tasks: 2, in_progress_tasks: 0, completed_tasks: 1, missed_tasks: 0, planned_minutes: 270, completed_minutes: 90,
    planned_hours: 4.5, completed_hours: 1.5, progress_percent: 33.3, ...over,
  };
}

const pending = makeTask();
const done = makeTask({ id: 2, entry_id: 'event-2', title: 'Read paper', status: 'Completed', estimated_minutes: 90, completed_minutes: 90, progress_percent: 100, study_category: 'Research', priority: 'Low', actions: { ...open, can_complete: false, can_uncomplete: true, can_miss: false, can_reschedule: false } });
const auto = makeTask({ id: 3, entry_id: 'event-3', title: 'Duolingo', origin: 'AUTO', generation_type: 'automatic', study_category: 'Language learning', start_time: '18:00', end_time: '19:00' });

const user = () => userEvent.setup({ advanceTimers: () => {} });
/** The filter chips live in their own group: a card also has a "Missed" action button. */
const filterButton = (name: string) => within(screen.getByRole('group', { name: 'Filter tasks' })).getByRole('button', { name });
const renderPageUnderTest = () => renderPage(<SelfStudyPage />, { path: '/self-study', route: '/self-study' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
  vi.mocked(examApi.list).mockResolvedValue([]);
  vi.mocked(projectApi.list).mockResolvedValue([]);
  vi.mocked(selfStudyPlanApi.list).mockResolvedValue([]);
  vi.mocked(selfStudyApi.progress).mockRejectedValue(new Error('not needed here')); // the progress section is optional
  vi.mocked(selfStudyApi.activity).mockResolvedValue([]);
  vi.mocked(selfStudyApi.list).mockResolvedValue({ tasks: [pending, done, auto], summary: makeSummary() });
});
afterEach(() => vi.useRealTimers());

describe('Self Study navigation and route', () => {
  it('has a Self Study tab between Projects and Timetable, after Dashboard and Exams', () => {
    renderPage(<Layout />);
    const nav = screen.getByRole('navigation', { name: 'Main sections' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Dashboard', 'Exams', 'Projects', 'Self Study', 'Timetable', 'Calendar', 'All Tasks', 'Settings']);
    expect(within(nav).getByRole('link', { name: 'Self Study' })).toHaveAttribute('href', '/self-study');
  });

  it('renders the /self-study page with its title and subtitle', async () => {
    renderPageUnderTest();
    expect(await screen.findByRole('heading', { name: 'Self Study' })).toBeInTheDocument();
    expect(screen.getByText('Plan and track independent learning.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View timetable' })).toHaveAttribute('href', '/timetable');
    expect(screen.getByRole('link', { name: 'View calendar' })).toHaveAttribute('href', '/calendar');
    expect(screen.getByRole('button', { name: /Add self-study task/ })).toBeInTheDocument();
  });
});

describe('Self Study page', () => {
  it('shows the summary cards from the API', async () => {
    renderPageUnderTest();
    await screen.findByTestId('self-study-summary');
    expect(within(screen.getByTestId('card-total')).getByText('3')).toBeInTheDocument();
    expect(within(screen.getByTestId('card-pending')).getByText('2')).toBeInTheDocument();
    expect(within(screen.getByTestId('card-completed')).getByText('1')).toBeInTheDocument();
    expect(screen.getByTestId('card-planned')).toHaveTextContent('4h 30m');
    expect(screen.getByTestId('card-done')).toHaveTextContent('1h 30m');
    expect(screen.getByTestId('card-progress')).toHaveTextContent('33.3%');
  });

  it('lists each task as a card with its labels, category and times', async () => {
    renderPageUnderTest();

    const card = await screen.findByTestId('self-study-1');
    expect(within(card).getByText('SELF STUDY')).toBeInTheDocument();
    expect(within(card).getByTestId('origin')).toHaveTextContent('MANUAL');
    expect(within(card).getByTestId('status')).toHaveTextContent('Pending');
    expect(within(card).getByText('Coding practice')).toBeInTheDocument();
    expect(within(card).getByText('Chapter 4')).toBeInTheDocument();
    expect(within(card).getByText(/3:00 PM–4:00 PM/)).toBeInTheDocument();
    expect(within(card).getByText(/High priority/)).toBeInTheDocument();
    expect(within(card).getByText('Not linked to an exam or project')).toBeInTheDocument();
    expect(within(screen.getByTestId('self-study-3')).getByTestId('origin')).toHaveTextContent('AUTO');
    expect(screen.getByText('Language learning')).toBeInTheDocument();
  });

  it('shows linked exam and project information', async () => {
    vi.mocked(selfStudyApi.list).mockResolvedValue({
      tasks: [makeTask({ linked: true, exam: { id: 1, name: 'Databases' }, lesson: { id: 4, title: 'SQL joins' } })], summary: makeSummary({ total_tasks: 1 }),
    });
    renderPageUnderTest();
    expect(await screen.findByText(/Counts towards: Databases · SQL joins/)).toBeInTheDocument();
  });

  it('fades completed cards but keeps them visible', async () => {
    renderPageUnderTest();
    const card = await screen.findByTestId('self-study-2');
    expect(card).toHaveClass('opacity-70');
    expect(within(card).getByTestId('status')).toHaveTextContent('Completed');
    expect(screen.getByTestId('self-study-1')).not.toHaveClass('opacity-70');
  });

  it('shows an empty state when there are no tasks, and never invents demo data', async () => {
    vi.mocked(selfStudyApi.list).mockResolvedValue({ tasks: [], summary: makeSummary({ total_tasks: 0, pending_tasks: 0, completed_tasks: 0, planned_minutes: 0, completed_minutes: 0, progress_percent: 0 }) });
    renderPageUnderTest();

    expect(await screen.findByTestId('self-study-empty')).toHaveTextContent('No self-study tasks yet');
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
    expect(selfStudyApi.list).toHaveBeenCalled();
  });

  it('says so when a filter matches nothing', async () => {
    vi.mocked(selfStudyApi.list).mockResolvedValueOnce({ tasks: [pending], summary: makeSummary() }).mockResolvedValue({ tasks: [], summary: makeSummary() });
    renderPageUnderTest();
    await screen.findByTestId('self-study-1');

    await user().click(filterButton('Missed'));

    expect(await screen.findByTestId('self-study-no-match')).toBeInTheDocument();
  });

  it('asks the API for the chosen filter and sort', async () => {
    renderPageUnderTest();
    const u = user();
    await screen.findByTestId('self-study-1');
    expect(selfStudyApi.list).toHaveBeenLastCalledWith({ sort: 'date' });

    for (const [label, expected] of [
      ['Pending', { sort: 'date', status: 'Pending' }],
      ['In progress', { sort: 'date', status: 'In Progress' }],
      ['Completed', { sort: 'date', status: 'Completed' }],
      ['Missed', { sort: 'date', status: 'Missed' }],
      ['High priority', { sort: 'date', priority: 'High' }],
      ['This week', { sort: 'date', period: 'week' }],
      ['This month', { sort: 'date', period: 'month' }],
      ['All', { sort: 'date' }],
    ] as const) {
      await u.click(filterButton(label));
      await waitFor(() => expect(selfStudyApi.list).toHaveBeenLastCalledWith(expected));
      expect(filterButton(label)).toHaveAttribute('aria-pressed', 'true');
    }

    await u.selectOptions(screen.getByLabelText('Sort tasks'), 'priority');
    await waitFor(() => expect(selfStudyApi.list).toHaveBeenLastCalledWith({ sort: 'priority' }));
    expect(within(screen.getByLabelText('Sort tasks')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Date', 'Priority', 'Status', 'Duration', 'Recently added']);
  });

  it('completes a task and reloads', async () => {
    vi.mocked(selfStudyApi.complete).mockResolvedValue({ message: 'Marked as completed.', task: { ...pending, status: 'Completed' }, progress: null });
    renderPageUnderTest();

    await user().click(within(await screen.findByTestId('self-study-1')).getByRole('button', { name: 'Complete' }));

    await waitFor(() => expect(selfStudyApi.complete).toHaveBeenCalledWith(1));
    await waitFor(() => expect(selfStudyApi.list).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Marked as completed.')).toBeInTheDocument();
  });

  it('tells the user which exam or project progress changed', async () => {
    vi.mocked(selfStudyApi.complete).mockResolvedValue({
      message: 'Marked as completed.', task: pending, progress: { type: 'exam', id: 1, name: 'Databases', actual_progress: 25 },
    });
    renderPageUnderTest();

    await user().click(within(await screen.findByTestId('self-study-1')).getByRole('button', { name: 'Complete' }));

    expect(await screen.findByText(/Databases: 25% done/)).toBeInTheDocument();
  });

  it('uncompletes a completed task', async () => {
    vi.mocked(selfStudyApi.uncomplete).mockResolvedValue({ message: 'Marked as pending again.', task: pending, progress: null });
    renderPageUnderTest();

    await user().click(within(await screen.findByTestId('self-study-2')).getByRole('button', { name: 'Uncomplete' }));

    await waitFor(() => expect(selfStudyApi.uncomplete).toHaveBeenCalledWith(2));
  });

  it('marks a task missed after confirming', async () => {
    vi.mocked(selfStudyApi.miss).mockResolvedValue({ message: 'Marked as missed.', task: { ...pending, status: 'Missed' }, progress: null });
    renderPageUnderTest();
    const u = user();

    await u.click(within(await screen.findByTestId('self-study-1')).getByRole('button', { name: 'Missed' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark as missed' }));

    await waitFor(() => expect(selfStudyApi.miss).toHaveBeenCalledWith(1, false));
  });

  it('reschedules a task to the chosen time', async () => {
    vi.mocked(selfStudyApi.reschedule).mockResolvedValue({ message: 'Rescheduled.', task: pending, progress: null });
    renderPageUnderTest();
    const u = user();

    await u.click(within(await screen.findByTestId('self-study-1')).getByRole('button', { name: 'Reschedule' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reschedule' }));

    await waitFor(() => expect(selfStudyApi.reschedule).toHaveBeenCalledWith(1, { scheduled_date: '2026-12-08', start_time: '15:00', end_time: '16:00' }));
  });

  it('deletes a task after confirming', async () => {
    vi.mocked(selfStudyApi.remove).mockResolvedValue();
    renderPageUnderTest();
    const u = user();

    await u.click(within(await screen.findByTestId('self-study-1')).getByRole('button', { name: 'Delete' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(selfStudyApi.remove).toHaveBeenCalledWith(1));
  });
});

describe('Add single session form', () => {
  const openForm = async () => {
    const u = user();
    await u.click(await screen.findByRole('button', { name: 'Add single session' }));
    return { u, dialog: screen.getByRole('dialog') };
  };

  it('renders every field, with self study categories and no required exam or project', async () => {
    renderPageUnderTest();
    const { dialog } = await openForm();

    for (const name of ['Title', 'Description or notes', 'Category', 'Priority', 'Fixed or flexible', 'Planned date', 'Start time (optional)', 'End time (optional)', 'Duration (minutes)']) {
      expect(within(dialog).getByLabelText(name)).toBeInTheDocument();
    }
    expect(within(within(dialog).getByLabelText('Category')).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['General learning', 'Reading', 'Coding practice', 'Language learning', 'Research', 'Revision', 'Other']);
    expect(within(dialog).getByLabelText('Related exam')).toHaveValue('');
    expect(within(dialog).getByLabelText('Related project')).toHaveValue('');
    expect(within(dialog).getByLabelText(/Automatically find the next free slot/)).not.toBeChecked();
  });

  it('saves an unlinked task with the entered details', async () => {
    vi.mocked(selfStudyApi.create).mockResolvedValue({ task: pending, auto_scheduled: false, message: 'Self-study task added.' });
    renderPageUnderTest();
    const { u, dialog } = await openForm();

    await u.type(within(dialog).getByLabelText('Title'), 'Learn Rust');
    await u.selectOptions(within(dialog).getByLabelText('Category'), 'Coding practice');
    await u.selectOptions(within(dialog).getByLabelText('Priority'), 'High');
    await u.click(within(dialog).getByRole('button', { name: 'Save task' }));

    await waitFor(() => expect(selfStudyApi.create).toHaveBeenCalledTimes(1));
    const body = vi.mocked(selfStudyApi.create).mock.calls[0][0];
    expect(body).toMatchObject({ title: 'Learn Rust', category: 'Coding practice', priority: 'High', date: '2026-12-08', estimated_minutes: 60, is_fixed: false, auto_schedule: false });
    expect(body).not.toHaveProperty('exam_id');
    expect(body).not.toHaveProperty('project_id');
    await waitFor(() => expect(selfStudyApi.list).toHaveBeenCalledTimes(2));
  });

  it('asks for the next free slot when automatic placement is chosen', async () => {
    vi.mocked(selfStudyApi.create).mockResolvedValue({ task: auto, auto_scheduled: true, message: 'Scheduled in the next free slot.' });
    renderPageUnderTest();
    const { u, dialog } = await openForm();

    await u.type(within(dialog).getByLabelText('Title'), 'Duolingo');
    await u.click(within(dialog).getByLabelText(/Automatically find the next free slot/));
    await u.click(within(dialog).getByRole('button', { name: 'Save task' }));

    await waitFor(() => expect(selfStudyApi.create).toHaveBeenCalledWith(expect.objectContaining({ title: 'Duolingo', auto_schedule: true })));
  });

  it('validates the title, the duration and the times before calling the API', async () => {
    renderPageUnderTest();
    const { u, dialog } = await openForm();

    await u.click(within(dialog).getByRole('button', { name: 'Save task' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Give the task a title');

    await u.type(within(dialog).getByLabelText('Title'), 'Read');
    const minutes = within(dialog).getByLabelText('Duration (minutes)');
    await u.clear(minutes);
    await u.type(minutes, '3');
    await u.click(within(dialog).getByRole('button', { name: 'Save task' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('at least 5 minutes');

    await u.clear(minutes);
    await u.type(minutes, '60');
    fireEvent.change(within(dialog).getByLabelText('Start time (optional)'), { target: { value: '02:00' } });
    await u.click(within(dialog).getByRole('button', { name: 'Save task' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('00:00–04:00');

    expect(selfStudyApi.create).not.toHaveBeenCalled();
  });

  it('shows the conflicting event and free slots when the time is taken', async () => {
    vi.mocked(selfStudyApi.create).mockRejectedValue({
      status: 422, message: 'This time is already occupied by another event.', errors: {},
      data: {
        code: 'slot_occupied',
        conflicts: [{ source: 'calendar_event', id: 5, title: 'Database lecture', type: 'lecture', date: '2026-12-08', start_time: '10:00', end_time: '12:00', minutes: 120, status: 'Pending', is_fixed: true, is_locked: true }],
        suggestions: [{ date: '2026-12-08', start_time: '13:00', end_time: '14:00', minutes: 60, label: 'Same day after the busy time' }],
      },
    });
    renderPageUnderTest();
    const { u, dialog } = await openForm();

    await u.type(within(dialog).getByLabelText('Title'), 'Learn Rust');
    await u.click(within(dialog).getByRole('button', { name: 'Save task' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('already occupied');
    expect(within(dialog).getByTestId('conflict-warning')).toHaveTextContent('Database lecture · 10:00 AM–12:00 PM');
    expect(within(dialog).getByTestId('free-slot-picker')).toHaveTextContent('1:00 PM–2:00 PM');
  });

  it('lets the user pick one of the suggested slots', async () => {
    vi.mocked(selfStudyApi.create).mockRejectedValueOnce({
      status: 422, message: 'Occupied.', errors: {},
      data: { code: 'slot_occupied', conflicts: [], suggestions: [{ date: '2026-12-09', start_time: '13:00', end_time: '14:00', minutes: 60, label: 'Next available day' }] },
    }).mockResolvedValue({ task: pending, auto_scheduled: false, message: 'Self-study task added.' });
    renderPageUnderTest();
    const { u, dialog } = await openForm();

    await u.type(within(dialog).getByLabelText('Title'), 'Learn Rust');
    await u.click(within(dialog).getByRole('button', { name: 'Save task' }));
    await u.click(await within(dialog).findByRole('button', { name: /Dec 9/ }));
    expect(within(dialog).getByLabelText('Planned date')).toHaveValue('2026-12-09');
    expect(within(dialog).getByLabelText('Start time (optional)')).toHaveValue('13:00');
    await u.click(within(dialog).getByRole('button', { name: 'Save task' }));

    await waitFor(() => expect(selfStudyApi.create).toHaveBeenLastCalledWith(expect.objectContaining({ date: '2026-12-09', start_time: '13:00', end_time: '14:00' })));
  });

  it('offers to add anyway when the day is over its work limit', async () => {
    vi.mocked(selfStudyApi.create).mockRejectedValueOnce({ status: 422, message: 'This day is already full.', errors: {}, data: { code: 'overload_confirmation_required' } })
      .mockResolvedValue({ task: pending, auto_scheduled: false, message: 'Self-study task added.' });
    renderPageUnderTest();
    const { u, dialog } = await openForm();

    await u.type(within(dialog).getByLabelText('Title'), 'Learn Rust');
    await u.click(within(dialog).getByRole('button', { name: 'Save task' }));
    await u.click(await within(dialog).findByRole('button', { name: 'Add anyway' }));

    await waitFor(() => expect(selfStudyApi.create).toHaveBeenLastCalledWith(expect.objectContaining({ confirm_overload: true })));
  });

  it('edits an existing task', async () => {
    vi.mocked(selfStudyApi.update).mockResolvedValue({ task: pending, message: 'Saved.' });
    renderPageUnderTest();
    const u = user();

    await u.click(within(await screen.findByTestId('self-study-1')).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Learn Rust');
    await u.clear(within(dialog).getByLabelText('Title'));
    await u.type(within(dialog).getByLabelText('Title'), 'Learn Rust ownership');
    await u.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(selfStudyApi.update).toHaveBeenCalledWith(1, expect.objectContaining({ title: 'Learn Rust ownership' })));
    expect(vi.mocked(selfStudyApi.update).mock.calls[0][1]).not.toHaveProperty('date'); // the time did not change
  });
});
