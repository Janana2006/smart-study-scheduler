import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SelfStudyPage from '../pages/SelfStudyPage';
import SelfStudyPlanPage from '../pages/SelfStudyPlanPage';
import { examApi } from '../services';
import { projectApi } from '../services/projectApi';
import { selfStudyApi } from '../services/selfStudyApi';
import { selfStudyPlanApi } from '../services/selfStudyPlanApi';
import { renderPage } from '../test/utils';
import type { SelfStudyTask } from '../types/selfStudy';
import type { PlanGeneration, PlanResult, SelfStudyLesson, SelfStudyPlan } from '../types/selfStudyPlan';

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

const generation = (over: Partial<PlanGeneration> = {}): PlanGeneration => ({
  sessions_created: 4, total_planned_minutes: 300, available_minutes: 600, remaining_minutes: 0, overload_warning: false, overload_message: null, ...over,
});

function makeLesson(over: Partial<SelfStudyLesson> = {}): SelfStudyLesson {
  return {
    id: 11, plan_id: 5, title: 'OOP', description: null, estimated_minutes: 180, completed_minutes: 60, remaining_minutes: 120, progress_percent: 33.3,
    priority: 'High', status: 'In progress', display_order: 1, completed_at: null, sessions_total: 2, sessions_completed: 1, ...over,
  };
}

function makePlan(over: Partial<SelfStudyPlan> = {}): SelfStudyPlan {
  return {
    id: 5, name: 'Master Java', description: 'Be job ready', category: 'Coding practice', priority: 'High', start_date: '2026-12-01', end_date: '2027-01-30',
    daily_hours: 2, status: 'Active', archived: false, days_remaining: 53, days_left: 53, lessons_total: 2, lessons_completed: 0, sessions_total: 4, sessions_pending: 3,
    sessions_completed: 1, sessions_missed: 0, next_session: { id: 21, title: 'Self study: OOP (2/2)', date: '2026-12-09', start_time: '08:00', end_time: '09:30' },
    total_minutes: 300, completed_minutes: 60, remaining_minutes: 240, actual_progress: 20, expected_progress: 13.3, progress_difference: 6.7, progress_status: 'Ahead',
    available_minutes: 6360, overload_warning: false, overload_message: null,
    lessons: [makeLesson(), makeLesson({ id: 12, title: 'Basics', estimated_minutes: 120, completed_minutes: 0, remaining_minutes: 120, progress_percent: 0, status: 'Not started', priority: 'Medium', sessions_completed: 0 })],
    ...over,
  };
}

const session = (over: Partial<SelfStudyTask> = {}): SelfStudyTask => ({
  id: 21, entry_id: 'event-21', title: 'Self study: OOP (2/2)', description: null, notes: null, event_type: 'self_study', label: 'SELF STUDY', study_category: 'Coding practice',
  origin: 'AUTO', generation_type: 'automatic', date: '2026-12-09', start_time: '08:00', end_time: '09:30', start_at: '2026-12-09 08:00', end_at: '2026-12-09 09:30',
  estimated_minutes: 90, completed_minutes: 0, progress_percent: 0, status: 'Pending', priority: 'High', is_fixed: false, is_locked: false, completed_at: null,
  reschedule_reason: null, original: null, rescheduled_from_id: null, linked: true, exam: null, lesson: null, project: null, project_task: null,
  plan: { id: 5, name: 'Master Java' }, plan_lesson: { id: 11, title: 'OOP' }, has_conflict: false, conflicts_with: [],
  actions: { can_complete: true, can_uncomplete: false, can_miss: true, can_reschedule: true, can_edit: true, can_delete: true }, ...over,
});

const summary = { total_tasks: 4, pending_tasks: 3, in_progress_tasks: 0, completed_tasks: 1, missed_tasks: 0, planned_minutes: 300, completed_minutes: 60, planned_hours: 5, completed_hours: 1, progress_percent: 20 };
const result = (plan = makePlan(), over: Partial<PlanResult> = {}): PlanResult => ({ plan, generation: generation(), message: 'Saved.', ...over });

const user = () => userEvent.setup({ advanceTimers: () => {} });

const renderDashboard = () => renderPage(
  <Routes>
    <Route path="/self-study" element={<SelfStudyPage />} />
    <Route path="/self-study/plans/:planId" element={<p>PLAN PAGE OPENED</p>} />
  </Routes>,
  { path: '/*', route: '/self-study' },
);
const renderPlan = () => renderPage(
  <Routes>
    <Route path="/self-study" element={<p>DASHBOARD OPENED</p>} />
    <Route path="/self-study/plans/:planId" element={<SelfStudyPlanPage />} />
  </Routes>,
  { path: '/*', route: '/self-study/plans/5' },
);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
  vi.mocked(examApi.list).mockResolvedValue([]);
  vi.mocked(projectApi.list).mockResolvedValue([]);
  vi.mocked(selfStudyApi.list).mockResolvedValue({ tasks: [session()], summary });
  vi.mocked(selfStudyPlanApi.list).mockResolvedValue([makePlan()]);
  vi.mocked(selfStudyApi.progress).mockRejectedValue(new Error('not needed here'));
  vi.mocked(selfStudyApi.activity).mockResolvedValue([]);
  vi.mocked(selfStudyPlanApi.get).mockResolvedValue({ plan: makePlan(), sessions: [session(), session({ id: 22, entry_id: 'event-22', title: 'Self study: OOP (1/2)', status: 'Completed' })] });
});
afterEach(() => vi.useRealTimers());

describe('Self Study dashboard: study plans', () => {
  it('lists the study plans with end date, hours a day, lessons and progress', async () => {
    renderDashboard();

    const card = await screen.findByTestId('plan-5');
    expect(within(card).getByText('Master Java')).toBeInTheDocument();
    expect(within(card).getByText(/Until Jan 30, 2027/)).toBeInTheDocument();
    expect(within(card).getByText(/53 days left · 2 h a day/)).toBeInTheDocument();
    expect(within(card).getByText(/20% done \(expected 13.3% by today\)/)).toBeInTheDocument();
    expect(within(card).getByText(/0\/2 lessons · 3 sessions to do/)).toBeInTheDocument();
    expect(within(card).getByText(/Next: Wed, Dec 9 8:00 AM/)).toBeInTheDocument();
    expect(within(card).getByTestId('plan-status')).toHaveTextContent('Ahead');
    expect(within(card).getByRole('link', { name: 'Open plan' })).toHaveAttribute('href', '/self-study/plans/5');
  });

  it('asks the user to add lessons when a plan has none', async () => {
    vi.mocked(selfStudyPlanApi.list).mockResolvedValue([makePlan({ lessons: [], lessons_total: 0, total_minutes: 0, completed_minutes: 0, actual_progress: 0, progress_status: null })]);
    renderDashboard();

    const card = await screen.findByTestId('plan-5');
    expect(within(card).getByText(/No lessons yet/)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Add lessons' })).toBeInTheDocument();
  });

  it('shows a plan overload warning on its card', async () => {
    vi.mocked(selfStudyPlanApi.list).mockResolvedValue([makePlan({ overload_warning: true, overload_message: 'The remaining lessons need about 5 hours a day.' })]);
    renderDashboard();
    expect(await within(await screen.findByTestId('plan-5')).findByRole('alert')).toHaveTextContent('need about 5 hours a day');
  });

  it('shows sessions below the plans, with the plan and lesson they belong to', async () => {
    renderDashboard();
    const card = await screen.findByTestId('self-study-21');
    expect(within(card).getByText('AUTO')).toBeInTheDocument();
    expect(within(card).getByText(/Counts towards: Master Java · OOP/)).toBeInTheDocument();
  });
});

describe('Add self-study task (study plan) form', () => {
  const openForm = async () => {
    renderDashboard();
    const u = user();
    await u.click(await screen.findByRole('button', { name: /Add self-study task/ }));
    return { u, dialog: screen.getByRole('dialog') };
  };

  it('asks for a name, an end date and hours per day, not for exam or project', async () => {
    const { dialog } = await openForm();

    for (const name of ['Task name', 'Description or goal', 'Category', 'Priority', 'Start date', 'End date', 'Hours per day']) {
      expect(within(dialog).getByLabelText(name)).toBeInTheDocument();
    }
    expect(within(dialog).getByLabelText('Start date')).toHaveValue('2026-12-08');
    expect(within(dialog).getByLabelText('Hours per day')).toHaveValue(1);
    expect(within(dialog).queryByLabelText('Related exam')).not.toBeInTheDocument();
  });

  it('shows how many hours the days between today and the end date give', async () => {
    const { dialog } = await openForm();

    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: '2027-01-30' } });
    fireEvent.change(within(dialog).getByLabelText('Hours per day'), { target: { value: '2' } });

    expect(within(dialog).getByTestId('plan-capacity')).toHaveTextContent('54 days × 2 h = up to 108 hours');
  });

  it('validates the name, the end date and the hours before calling the API', async () => {
    const { u, dialog } = await openForm();

    await u.click(within(dialog).getByRole('button', { name: 'Create plan' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Give the study plan a name');

    await u.type(within(dialog).getByLabelText('Task name'), 'Master Java');
    await u.click(within(dialog).getByRole('button', { name: 'Create plan' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Choose the end date');

    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: '2026-12-01' } });
    await u.click(within(dialog).getByRole('button', { name: 'Create plan' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('end date');

    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: '2027-01-30' } });
    fireEvent.change(within(dialog).getByLabelText('Hours per day'), { target: { value: '0' } });
    await u.click(within(dialog).getByRole('button', { name: 'Create plan' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('between 0.5 and 12');

    expect(selfStudyPlanApi.create).not.toHaveBeenCalled();
  });

  it('creates the plan and opens it so lessons can be added', async () => {
    vi.mocked(selfStudyPlanApi.create).mockResolvedValue(result(makePlan({ lessons: [], lessons_total: 0 }), { message: 'Study plan created. Add the lessons you want to cover.' }));
    const { u, dialog } = await openForm();

    await u.type(within(dialog).getByLabelText('Task name'), 'Master Java');
    await u.selectOptions(within(dialog).getByLabelText('Category'), 'Coding practice');
    await u.selectOptions(within(dialog).getByLabelText('Priority'), 'High');
    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: '2027-01-30' } });
    fireEvent.change(within(dialog).getByLabelText('Hours per day'), { target: { value: '2' } });
    await u.click(within(dialog).getByRole('button', { name: 'Create plan' }));

    await waitFor(() => expect(selfStudyPlanApi.create).toHaveBeenCalledWith({
      name: 'Master Java', description: null, category: 'Coding practice', priority: 'High', start_date: '2026-12-08', end_date: '2027-01-30', daily_hours: 2,
    }));
    expect(await screen.findByText('PLAN PAGE OPENED')).toBeInTheDocument();
  });

  it('shows the server error, for example when the end date is in the past', async () => {
    vi.mocked(selfStudyPlanApi.create).mockRejectedValue({ status: 422, message: 'The end date cannot be in the past.', errors: { end_date: ['The end date cannot be in the past.'] } });
    const { u, dialog } = await openForm();

    await u.type(within(dialog).getByLabelText('Task name'), 'Master Java');
    fireEvent.change(within(dialog).getByLabelText('End date'), { target: { value: '2027-01-30' } });
    await u.click(within(dialog).getByRole('button', { name: 'Create plan' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('cannot be in the past');
  });
});

describe('Study plan page', () => {
  it('shows the plan, its progress, its lessons and its sessions', async () => {
    renderPlan();

    expect(await screen.findByRole('heading', { name: 'Master Java' })).toBeInTheDocument();
    expect(screen.getByText(/2 hours a day/)).toBeInTheDocument();
    expect(screen.getByTestId('actual-progress')).toHaveTextContent('20.0%');
    expect(screen.getByTestId('expected-progress')).toHaveTextContent('13.3%');
    expect(screen.getByTestId('plan-status')).toHaveTextContent('Ahead');
    expect(within(screen.getByTestId('lesson-11')).getByText('OOP')).toBeInTheDocument();
    expect(within(screen.getByTestId('lesson-11')).getByTestId('lesson-status')).toHaveTextContent('In progress');
    expect(within(screen.getByTestId('lesson-12')).getByTestId('lesson-status')).toHaveTextContent('Not started');
    expect(screen.getByTestId('self-study-21')).toBeInTheDocument();
    expect(selfStudyPlanApi.get).toHaveBeenCalledWith(5);
  });

  it('explains what to do when there are no lessons yet', async () => {
    vi.mocked(selfStudyPlanApi.get).mockResolvedValue({ plan: makePlan({ lessons: [], lessons_total: 0 }), sessions: [] });
    renderPlan();

    expect(await screen.findByTestId('lessons-empty')).toHaveTextContent('No lessons yet');
    expect(screen.getByTestId('sessions-empty')).toHaveTextContent('Sessions appear here once you add lessons');
  });

  it('adds a lesson inside the plan and reloads the schedule', async () => {
    vi.mocked(selfStudyPlanApi.addLesson).mockResolvedValue(result(makePlan(), { message: 'Lesson added and the schedule updated.' }));
    renderPlan();
    const u = user();

    await u.click((await screen.findAllByRole('button', { name: /Add lesson/ }))[0]);
    const dialog = screen.getByRole('dialog');
    await u.type(within(dialog).getByLabelText('Lesson title'), 'Streams');
    fireEvent.change(within(dialog).getByLabelText('Time needed (minutes)'), { target: { value: '90' } });
    await u.selectOptions(within(dialog).getByLabelText('Priority'), 'High');
    await u.click(within(dialog).getByRole('button', { name: 'Add lesson' }));

    await waitFor(() => expect(selfStudyPlanApi.addLesson).toHaveBeenCalledWith(5, { title: 'Streams', description: null, estimated_minutes: 90, priority: 'High' }));
    await waitFor(() => expect(selfStudyPlanApi.get).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Lesson added and the schedule updated.')).toBeInTheDocument();
  });

  it('validates a lesson before saving it', async () => {
    renderPlan();
    const u = user();

    await u.click((await screen.findAllByRole('button', { name: /Add lesson/ }))[0]);
    const dialog = screen.getByRole('dialog');
    await u.click(within(dialog).getByRole('button', { name: 'Add lesson' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Give the lesson a title');

    await u.type(within(dialog).getByLabelText('Lesson title'), 'Streams');
    fireEvent.change(within(dialog).getByLabelText('Time needed (minutes)'), { target: { value: '2' } });
    await u.click(within(dialog).getByRole('button', { name: 'Add lesson' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('at least 5 minutes');

    expect(selfStudyPlanApi.addLesson).not.toHaveBeenCalled();
  });

  it('warns when the lessons do not fit before the end date', async () => {
    vi.mocked(selfStudyPlanApi.addLesson).mockResolvedValue(result(makePlan(), {
      generation: generation({ overload_warning: true, remaining_minutes: 240, overload_message: '240 minutes of study cannot fit before the end date at 2 hours a day.' }),
    }));
    renderPlan();
    const u = user();

    await u.click((await screen.findAllByRole('button', { name: /Add lesson/ }))[0]);
    const dialog = screen.getByRole('dialog');
    await u.type(within(dialog).getByLabelText('Lesson title'), 'Everything');
    await u.click(within(dialog).getByRole('button', { name: 'Add lesson' }));

    expect(await screen.findByText(/240 minutes of study cannot fit before the end date/)).toBeInTheDocument();
  });

  it('shows the plan warning when the remaining work needs more hours a day', async () => {
    vi.mocked(selfStudyPlanApi.get).mockResolvedValue({ plan: makePlan({ overload_warning: true, overload_message: 'The remaining lessons need about 6 hours a day.' }), sessions: [] });
    renderPlan();
    expect(await screen.findByTestId('progress-warning')).toHaveTextContent('need about 6 hours a day');
  });

  it('edits a lesson', async () => {
    vi.mocked(selfStudyPlanApi.updateLesson).mockResolvedValue(result());
    renderPlan();
    const u = user();

    await u.click(within(await screen.findByTestId('lesson-11')).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Lesson title')).toHaveValue('OOP');
    fireEvent.change(within(dialog).getByLabelText('Time needed (minutes)'), { target: { value: '240' } });
    await u.click(within(dialog).getByRole('button', { name: 'Save lesson' }));

    await waitFor(() => expect(selfStudyPlanApi.updateLesson).toHaveBeenCalledWith(5, 11, expect.objectContaining({ title: 'OOP', estimated_minutes: 240 })));
  });

  it('deletes a lesson after confirming', async () => {
    vi.mocked(selfStudyPlanApi.deleteLesson).mockResolvedValue(result());
    renderPlan();
    const u = user();

    await u.click(within(await screen.findByTestId('lesson-12')).getByRole('button', { name: 'Delete' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete lesson' }));

    await waitFor(() => expect(selfStudyPlanApi.deleteLesson).toHaveBeenCalledWith(5, 12));
  });

  it('regenerates the plan', async () => {
    vi.mocked(selfStudyPlanApi.generate).mockResolvedValue(result(makePlan(), { message: 'Study plan regenerated.' }));
    renderPlan();

    await user().click(await screen.findByRole('button', { name: 'Regenerate plan' }));

    await waitFor(() => expect(selfStudyPlanApi.generate).toHaveBeenCalledWith(5));
    expect(await screen.findByText('Study plan regenerated.')).toBeInTheDocument();
  });

  it('edits the plan hours and end date', async () => {
    vi.mocked(selfStudyPlanApi.update).mockResolvedValue(result());
    renderPlan();
    const u = user();

    await u.click(await screen.findByRole('button', { name: 'Edit plan' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Task name')).toHaveValue('Master Java');
    fireEvent.change(within(dialog).getByLabelText('Hours per day'), { target: { value: '3' } });
    await u.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(selfStudyPlanApi.update).toHaveBeenCalledWith(5, expect.objectContaining({ daily_hours: 3, end_date: '2027-01-30' })));
  });

  it('deletes the plan and returns to Self Study', async () => {
    vi.mocked(selfStudyPlanApi.remove).mockResolvedValue();
    renderPlan();
    const u = user();

    await u.click(await screen.findByRole('button', { name: 'Delete plan' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete plan' }));

    await waitFor(() => expect(selfStudyPlanApi.remove).toHaveBeenCalledWith(5));
    expect(await screen.findByText('DASHBOARD OPENED')).toBeInTheDocument();
  });

  it('completes a scheduled session and shows the plan progress', async () => {
    vi.mocked(selfStudyApi.complete).mockResolvedValue({
      message: 'Marked as completed.', task: session({ status: 'Completed' }), progress: { type: 'self_study', id: 5, name: 'Master Java', actual_progress: 50 },
    });
    renderPlan();

    await user().click(within(await screen.findByTestId('self-study-21')).getByRole('button', { name: 'Complete' }));

    await waitFor(() => expect(selfStudyApi.complete).toHaveBeenCalledWith(21));
    expect(await screen.findByText(/Master Java: 50% done/)).toBeInTheDocument();
    await waitFor(() => expect(selfStudyPlanApi.get).toHaveBeenCalledTimes(2));
  });

  it('shows a message when the plan does not exist', async () => {
    vi.mocked(selfStudyPlanApi.get).mockRejectedValue({ status: 404, message: 'No query results for model.', errors: {} });
    renderPlan();
    expect(await screen.findByText(/No query results/)).toBeInTheDocument();
  });
});
