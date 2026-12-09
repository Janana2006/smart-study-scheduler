import { screen, waitFor, within } from '@testing-library/react';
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
import type { SelfStudyPlan } from '../types/selfStudyPlan';
import type { SelfStudyActivityItem, SelfStudyDay, SelfStudyProgress } from '../types/selfStudyProgress';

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

const days = (n: number, end = '2026-12-08'): SelfStudyDay[] => Array.from({ length: n }, (_, i) => {
  const d = new Date(`${end}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (n - 1 - i));
  return { date: d.toISOString().slice(0, 10), planned_minutes: i === n - 1 ? 120 : 60, completed_minutes: i === n - 1 ? 90 : 60, sessions_completed: 1 };
});

function makeProgress(over: Partial<SelfStudyProgress> = {}): SelfStudyProgress {
  return {
    actual_progress: 33.3, expected_progress: 20, progress_difference: 13.3, progress_status: 'Ahead', total_minutes: 270, completed_minutes: 90, remaining_minutes: 180,
    plans_total: 2, plans_completed: 1, plans_active: 1, lessons_total: 5, lessons_completed: 3, sessions_total: 6, sessions_completed: 2, sessions_pending: 3, sessions_missed: 1,
    single_sessions: 1, streak_days: 4,
    this_week: { from: '2026-12-07', to: '2026-12-13', planned_minutes: 300, completed_minutes: 150, sessions_completed: 2, sessions_total: 4 },
    last_7_days: days(7),
    by_category: [
      { category: 'Coding practice', planned_minutes: 180, completed_minutes: 90, percent: 50, sessions: 3 },
      { category: 'Reading', planned_minutes: 90, completed_minutes: 0, percent: 0, sessions: 1 },
    ],
    plans: [], overload_warnings: [], ...over,
  };
}

const activity = (over: Partial<SelfStudyActivityItem> = {}): SelfStudyActivityItem => ({
  id: 1, action: 'task_completed', label: 'Completed', title: 'Learn Rust', minutes: 60, linked: false, old_status: 'Pending', new_status: 'Completed', at: '2026-12-08 09:30', ...over,
});

const session = (over: Partial<SelfStudyTask> = {}): SelfStudyTask => ({
  id: 1, entry_id: 'event-1', title: 'Learn Rust', description: null, notes: null, event_type: 'self_study', label: 'SELF STUDY', study_category: 'Coding practice',
  origin: 'MANUAL', generation_type: 'manual', date: '2026-12-08', start_time: '15:00', end_time: '16:00', start_at: '2026-12-08 15:00', end_at: '2026-12-08 16:00',
  estimated_minutes: 60, completed_minutes: 0, progress_percent: 0, status: 'Pending', priority: 'High', is_fixed: false, is_locked: false, completed_at: null,
  reschedule_reason: null, original: null, rescheduled_from_id: null, linked: false, exam: null, lesson: null, project: null, project_task: null, plan: null, plan_lesson: null,
  has_conflict: false, conflicts_with: [], actions: { can_complete: true, can_uncomplete: false, can_miss: true, can_reschedule: true, can_edit: true, can_delete: true }, ...over,
});

const summary = { total_tasks: 6, pending_tasks: 3, in_progress_tasks: 0, completed_tasks: 2, missed_tasks: 1, planned_minutes: 270, completed_minutes: 90, planned_hours: 4.5, completed_hours: 1.5, progress_percent: 33.3 };

const renderDashboard = () => renderPage(<Routes><Route path="/self-study" element={<SelfStudyPage />} /></Routes>, { path: '/*', route: '/self-study' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
  vi.mocked(examApi.list).mockResolvedValue([]);
  vi.mocked(projectApi.list).mockResolvedValue([]);
  vi.mocked(selfStudyPlanApi.list).mockResolvedValue([]);
  vi.mocked(selfStudyApi.list).mockResolvedValue({ tasks: [session()], summary });
  vi.mocked(selfStudyApi.progress).mockResolvedValue(makeProgress());
  vi.mocked(selfStudyApi.activity).mockResolvedValue([activity()]);
});
afterEach(() => vi.useRealTimers());

describe('Self Study progress', () => {
  it('shows the overall progress like the exam progress card', async () => {
    renderDashboard();

    const card = await screen.findByRole('region', { name: 'Self study progress' });
    expect(within(card).getByTestId('actual-progress')).toHaveTextContent('33.3%');
    expect(within(card).getByTestId('expected-progress')).toHaveTextContent('20.0%');
    expect(within(card).getByTestId('progress-difference')).toHaveTextContent('Difference: +13.3% versus plan');
    expect(within(card).getByTestId('progress-status')).toHaveTextContent('Ahead');
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');
    expect(within(card).getByText('Plans done').nextSibling).toHaveTextContent('1/2');
    expect(within(card).getByText('Lessons').nextSibling).toHaveTextContent('3/5');
    expect(within(card).getByText('Studied').nextSibling).toHaveTextContent('1h 30m');
    expect(within(card).getByText('Remaining').nextSibling).toHaveTextContent('3h');
  });

  it('shows Behind with a negative difference', async () => {
    vi.mocked(selfStudyApi.progress).mockResolvedValue(makeProgress({ actual_progress: 10, expected_progress: 60, progress_difference: -50, progress_status: 'Behind' }));
    renderDashboard();

    const card = await screen.findByRole('region', { name: 'Self study progress' });
    expect(within(card).getByTestId('progress-status')).toHaveTextContent('Behind');
    expect(within(card).getByTestId('progress-difference')).toHaveTextContent('Difference: -50.0% versus plan');
  });

  it('shows a Completed status when everything is done', async () => {
    vi.mocked(selfStudyApi.progress).mockResolvedValue(makeProgress({ actual_progress: 100, progress_status: 'Completed', remaining_minutes: 0 }));
    renderDashboard();
    expect(await screen.findByTestId('progress-status')).toHaveTextContent('Completed');
  });

  it('warns about plans that will not fit before their end date', async () => {
    vi.mocked(selfStudyApi.progress).mockResolvedValue(makeProgress({ overload_warnings: [{ plan_id: 5, name: 'Master Java', message: 'The remaining lessons need about 6 hours a day.' }] }));
    renderDashboard();
    expect(await screen.findByTestId('progress-warning')).toHaveTextContent('Master Java: The remaining lessons need about 6 hours a day.');
  });

  it('shows this week, the streak and the missed sessions', async () => {
    renderDashboard();

    const week = await screen.findByTestId('week-card');
    expect(within(week).getByTestId('week-hours')).toHaveTextContent('2h 30m');
    expect(week).toHaveTextContent('studied of 5h planned · 2/4 sessions');
    expect(within(week).getByTestId('streak')).toHaveTextContent('4 days 🔥');
    expect(within(week).getByTestId('missed-count')).toHaveTextContent('1');
  });

  it('shows a streak of one day without the flame', async () => {
    vi.mocked(selfStudyApi.progress).mockResolvedValue(makeProgress({ streak_days: 1, sessions_missed: 0 }));
    renderDashboard();
    expect(await screen.findByTestId('streak')).toHaveTextContent(/^1 day$/);
  });

  it('draws the last 7 days with planned and completed time', async () => {
    renderDashboard();

    const chart = await screen.findByTestId('study-chart');
    expect(within(chart).getAllByRole('listitem')).toHaveLength(7);
    expect(within(chart).getByTestId('day-2026-12-08')).toHaveAttribute('title', expect.stringContaining('1h 30m done of 2h planned'));
    expect(within(chart).getByTestId('day-2026-12-02')).toBeInTheDocument();
    expect(chart).toHaveTextContent('Last 7 days');
    expect(chart).toHaveTextContent('Planned');
    expect(chart).toHaveTextContent('Completed');
  });

  it('shows progress per category', async () => {
    renderDashboard();

    const coding = await screen.findByTestId('category-Coding practice');
    expect(coding).toHaveTextContent('1h 30m of 3h · 50%');
    expect(screen.getByTestId('category-Reading')).toHaveTextContent('0m of 1h 30m · 0%');
  });

  it('shows the recent activity log', async () => {
    vi.mocked(selfStudyApi.activity).mockResolvedValue([
      activity({ id: 3, action: 'task_missed', label: 'Marked as missed', title: 'Read paper', at: '2026-12-08 10:00' }),
      activity({ id: 2, action: 'task_uncompleted', label: 'Marked as not completed', title: 'Learn Rust', at: '2026-12-08 09:45' }),
      activity({ id: 1, linked: true, at: '2026-12-08 09:30' }),
    ]);
    renderDashboard();

    const log = await screen.findByTestId('recent-activity');
    expect(within(log).getAllByRole('listitem')).toHaveLength(3);
    expect(within(log).getByTestId('activity-3')).toHaveTextContent('Marked as missed · Read paper');
    expect(within(log).getByTestId('activity-1')).toHaveTextContent('Completed · Learn Rust');
    expect(within(log).getByTestId('activity-1')).toHaveTextContent('1h · Dec 8 9:30 AM · counts towards a lesson');
    expect(selfStudyApi.activity).toHaveBeenCalledWith(8);
  });

  it('says so when there is no activity or no category yet', async () => {
    vi.mocked(selfStudyApi.activity).mockResolvedValue([]);
    vi.mocked(selfStudyApi.progress).mockResolvedValue(makeProgress({ by_category: [] }));
    renderDashboard();

    expect(await screen.findByText(/Nothing yet\. Complete a session/)).toBeInTheDocument();
    expect(screen.getByTestId('category-breakdown')).toHaveTextContent('No sessions yet.');
  });

  it('asks to add work when nothing is planned', async () => {
    vi.mocked(selfStudyApi.progress).mockResolvedValue(makeProgress({
      actual_progress: 0, expected_progress: 0, progress_difference: 0, progress_status: null, total_minutes: 0, completed_minutes: 0, remaining_minutes: 0,
      plans_total: 1, sessions_total: 0, lessons_total: 0, lessons_completed: 0, plans_completed: 0, by_category: [],
    }));
    renderDashboard();

    const card = await screen.findByRole('region', { name: 'Self study progress' });
    expect(within(card).getByTestId('progress-status')).toHaveTextContent('Nothing planned yet');
    expect(within(card).getByTestId('progress-difference')).toHaveTextContent('Add a study plan or a session to start tracking your progress.');
  });

  it('is hidden on a brand new account', async () => {
    vi.mocked(selfStudyApi.list).mockResolvedValue({ tasks: [], summary: { ...summary, total_tasks: 0 } });
    vi.mocked(selfStudyApi.progress).mockResolvedValue(makeProgress({ sessions_total: 0, plans_total: 0 }));
    renderDashboard();

    expect(await screen.findByTestId('self-study-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('self-study-progress')).not.toBeInTheDocument();
  });

  it('does not break the page when progress cannot be loaded', async () => {
    vi.mocked(selfStudyApi.progress).mockRejectedValue(new Error('server error'));
    renderDashboard();

    expect(await screen.findByTestId('self-study-1')).toBeInTheDocument();
    expect(screen.queryByTestId('self-study-progress')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('refreshes the progress after a task is completed', async () => {
    vi.mocked(selfStudyApi.complete).mockResolvedValue({ message: 'Marked as completed.', task: session({ status: 'Completed' }), progress: null });
    renderDashboard();
    await screen.findByRole('region', { name: 'Self study progress' });
    expect(selfStudyApi.progress).toHaveBeenCalledTimes(1);

    await userEvent.setup({ advanceTimers: () => {} }).click(within(await screen.findByTestId('self-study-1')).getByRole('button', { name: 'Complete' }));

    await waitFor(() => expect(selfStudyApi.progress).toHaveBeenCalledTimes(2));
    expect(selfStudyApi.activity).toHaveBeenCalledTimes(2);
  });
});

describe('Study plan progress', () => {
  const plan = (over: Partial<SelfStudyPlan> = {}): SelfStudyPlan => ({
    id: 5, name: 'Master Java', description: null, category: 'Coding practice', priority: 'High', start_date: '2026-12-01', end_date: '2027-01-30', daily_hours: 2,
    status: 'Active', archived: false, days_remaining: 53, days_left: 53, lessons_total: 2, lessons_completed: 1, sessions_total: 4, sessions_pending: 3, sessions_completed: 1,
    sessions_missed: 0, next_session: null, total_minutes: 300, completed_minutes: 150, remaining_minutes: 150, actual_progress: 50, expected_progress: 40, progress_difference: 10,
    progress_status: 'Ahead', available_minutes: 6000, overload_warning: false, overload_message: null, lessons: [], ...over,
  });
  const renderPlan = () => renderPage(<Routes><Route path="/self-study/plans/:planId" element={<SelfStudyPlanPage />} /></Routes>, { path: '/*', route: '/self-study/plans/5' });

  it('shows the plan progress and the last 14 days', async () => {
    vi.mocked(selfStudyPlanApi.get).mockResolvedValue({ plan: plan(), sessions: [], history: days(14) });
    renderPlan();

    const card = await screen.findByRole('region', { name: 'Plan progress' });
    expect(within(card).getByTestId('actual-progress')).toHaveTextContent('50.0%');
    expect(within(card).getByTestId('expected-progress')).toHaveTextContent('40.0%');
    expect(within(card).getByTestId('progress-difference')).toHaveTextContent('Difference: +10.0% versus plan');
    expect(within(card).getByTestId('plan-status')).toHaveTextContent('Ahead');
    expect(within(card).getByText('Days left').nextSibling).toHaveTextContent('53');
    expect(within(card).getByText('Lessons').nextSibling).toHaveTextContent('1/2');
    expect(within(card).getByText('Studied').nextSibling).toHaveTextContent('2h 30m');
    expect(within(card).getByText('Remaining').nextSibling).toHaveTextContent('2h 30m');
    expect(within(screen.getByTestId('study-chart')).getAllByRole('listitem')).toHaveLength(14);
    expect(screen.getByTestId('study-chart')).toHaveTextContent('Last 14 days');
  });

  it('asks to add lessons when the plan has none and shows no chart without history', async () => {
    vi.mocked(selfStudyPlanApi.get).mockResolvedValue({ plan: plan({ lessons_total: 0, lessons_completed: 0, total_minutes: 0, completed_minutes: 0, remaining_minutes: 0, actual_progress: 0, expected_progress: 0, progress_difference: 0, progress_status: null }), sessions: [] });
    renderPlan();

    const card = await screen.findByRole('region', { name: 'Plan progress' });
    expect(within(card).getByTestId('progress-difference')).toHaveTextContent('Add lessons to start tracking your progress.');
    expect(within(card).getByTestId('plan-status')).toHaveTextContent('Nothing planned yet');
    expect(screen.queryByTestId('study-chart')).not.toBeInTheDocument();
  });
});
