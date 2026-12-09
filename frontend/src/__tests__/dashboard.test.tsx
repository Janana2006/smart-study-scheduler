import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CATEGORY_STYLE } from '../components/calendar/categories';
import { Layout } from '../components/Layout';
import DashboardPage from '../pages/DashboardPage';
import { SCHEDULE_CHANGED_EVENT } from '../services/calendarApi';
import { dashboardApi } from '../services/dashboardApi';
import { timetableApi } from '../services/timetableApi';
import { makeItem, makeLecture } from '../test/calendarUtils';
import { renderPage } from '../test/utils';
import type { Dashboard, DeadlineItem, FocusItem, MissedItem, OverallProgress } from '../types/dashboard';
import type { TimetableEntry } from '../types/timetable';

vi.mock('../services/dashboardApi', () => ({ dashboardApi: { get: vi.fn() } }));
vi.mock('../services/timetableApi', () => ({ timetableApi: { complete: vi.fn() } }));
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 1, name: 'janana sathsidu jayasuriya', email: 'j@x.co', timezone: 'Asia/Colombo', clock_format: '24h' }, loading: false, logout: vi.fn(), updateUser: vi.fn() }),
}));

const none = { can_complete: false, can_uncomplete: false, can_miss: false, can_reschedule: false, can_edit: false, can_delete: false };
const entry = (item: ReturnType<typeof makeItem>, origin: TimetableEntry['origin'] = 'AUTO'): TimetableEntry => ({ ...item, origin, actions: { ...none, can_complete: item.status === 'Pending' } });

const examItem = entry(makeItem({ id: 'study-1', title: 'Database normalization', date: '2026-12-07', start_time: '09:00', end_time: '10:00', minutes: 60 }));
const lectureItem = entry(makeLecture({ id: 'event-7', title: 'Database lecture', date: '2026-12-07', start_time: '11:00', end_time: '12:00', minutes: 60 }), 'FIXED');
const projectItem = entry(makeItem({ id: 'event-9', source: 'calendar_event', title: 'Project research', date: '2026-12-07', start_time: '14:00', end_time: '15:00', category: 'project_work', event_type: 'project_work', priority: 'High', related_name: 'Capstone' }), 'MANUAL');
const selfStudyItem = entry(makeItem({ id: 'event-10', source: 'calendar_event', title: 'SQL joins revision', date: '2026-12-07', start_time: '19:00', end_time: '20:00', category: 'self_study', event_type: 'self_study', status: 'Completed', related_name: null }), 'MANUAL');

const focus = (over: Partial<FocusItem> = {}): FocusItem => ({
  id: 'study-1', title: 'Database normalization', event_type: 'study', category: 'exam_study', origin: 'AUTO', source: 'study_session', start_time: '09:00', end_time: '10:00', minutes: 60,
  priority: 'High', related_name: 'Databases', status: 'Pending', is_fixed: false, is_work: true, deadline: '2027-01-30', can_complete: true, ...over,
});

const progress = (over: Partial<OverallProgress> = {}): OverallProgress => ({
  completed_tasks: 19, total_tasks: 42, remaining_tasks: 23, completed_minutes: 735, total_planned_minutes: 1680, remaining_minutes: 945, percentage: 43.75, status: 'In progress', ...over,
});

const deadline = (over: Partial<DeadlineItem> = {}): DeadlineItem => ({
  type: 'exam', id: 1, title: 'Databases', date: '2026-12-09', time: '09:30', days_remaining: 2, deadline_status: 'Due within 3 days', progress: 41.6, warning: true, link: '/exams/1', link_label: 'View exam', ...over,
});

const missedItem = (over: Partial<MissedItem> = {}): MissedItem => ({
  id: 'study-5', title: 'Missed revision', date: '2026-12-05', start_time: '09:00', end_time: '10:00', minutes: 60, event_type: 'study', category: 'exam_study', origin: 'AUTO',
  related_name: 'Databases', status: 'Missed', priority: 'Medium', can_reschedule: true, ...over,
});

function makeDashboard(over: Partial<Dashboard> = {}): Dashboard {
  return {
    user: { id: 1, name: 'janana sathsidu jayasuriya' },
    today: { date: '2026-12-07', timezone: 'Asia/Colombo', planned_minutes: 360, completed_minutes: 135, remaining_minutes: 225, completed_tasks: 3, total_tasks: 7, daily_capacity_minutes: 480, capacity_used_percentage: 75, workload_status: 'Balanced' },
    overall_progress: progress(),
    today_timetable: [examItem, lectureItem, projectItem, selfStudyItem],
    focus_items: [focus(), focus({ id: 'event-9', title: 'Project research', category: 'project_work', origin: 'MANUAL', priority: 'Medium', start_time: '14:00', end_time: '15:00', related_name: 'Capstone' })],
    upcoming_deadlines: [deadline()],
    missed_items: [],
    ...over,
  };
}

const user = () => userEvent.setup({ advanceTimers: () => {} });
const renderDashboard = () => renderPage(
  <Routes>
    <Route path="/dashboard" element={<DashboardPage />} />
    <Route path="/timetable" element={<p>TIMETABLE OPENED</p>} />
    <Route path="/all-tasks" element={<p>ALL TASKS OPENED</p>} />
  </Routes>,
  { path: '/*', route: '/dashboard' },
);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-07T09:00:00Z')); // 14:30 on Monday 7 December in Colombo
  vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard());
});
afterEach(() => vi.useRealTimers());

describe('Dashboard navigation', () => {
  it('is the first navigation tab, before Exams', () => {
    renderPage(<Layout />, { route: '/dashboard' });
    const nav = screen.getByRole('navigation', { name: 'Main sections' });
    const names = within(nav).getAllByRole('link').map((l) => l.textContent);
    expect(names).toEqual(['Dashboard', 'Exams', 'Projects', 'Self Study', 'Timetable', 'Calendar', 'All Tasks', 'Settings']);
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/dashboard');
    expect(within(nav).getByRole('link', { name: 'Exams' })).toHaveAttribute('href', '/exams');
  });

  it('highlights the active tab', () => {
    renderPage(<Layout />, { route: '/dashboard' });
    const nav = screen.getByRole('navigation', { name: 'Main sections' });
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Exams' })).not.toHaveAttribute('aria-current');
  });

  it('highlights Exams on an exam page, not Dashboard', () => {
    renderPage(<Layout />, { route: '/exams/5' });
    const nav = screen.getByRole('navigation', { name: 'Main sections' });
    expect(within(nav).getByRole('link', { name: 'Exams' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
  });
});

describe('Dashboard header', () => {
  it('greets the user by first name with the date, time and timezone', async () => {
    renderDashboard();

    expect(await screen.findByRole('heading', { name: 'Good afternoon, Janana' })).toBeInTheDocument();
    expect(screen.getByText('Here is your study and project progress for today.')).toBeInTheDocument();
    expect(screen.getByTestId('header-date')).toHaveTextContent('Monday, 7 December 2026');
    expect(screen.getByTestId('header-time')).toHaveTextContent('14:30:00');
    expect(screen.getByTestId('header-timezone')).toHaveTextContent('Asia/Colombo');
  });

  it('is read-only: the header has no buttons', async () => {
    renderDashboard();
    const header = await screen.findByTestId('dashboard-header');
    expect(within(header).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('Dashboard page', () => {
  it('shows a loading state and then asks the API for the dashboard', async () => {
    vi.mocked(dashboardApi.get).mockReturnValue(new Promise(() => {}));
    renderDashboard();
    expect(await screen.findByRole('status')).toHaveTextContent(/loading/i);
  });

  it('shows the error when the API fails', async () => {
    vi.mocked(dashboardApi.get).mockRejectedValue({ status: 500, message: 'Server exploded', errors: {} });
    renderDashboard();
    expect(await screen.findByRole('alert')).toHaveTextContent('Server exploded');
  });

  it('shows the sections in order: today, timetable, focus, overall progress, deadlines', async () => {
    renderDashboard();
    await screen.findByTestId('overall-progress');

    const order = ['today-summary', 'today-timeline', 'focus-list', 'overall-progress', 'upcoming-deadlines'].map((id) => screen.getByTestId(id));
    order.slice(1).forEach((el, i) => expect(order[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
  });
});

describe('Today summary', () => {
  it('shows planned, completed and remaining time, the tasks, the capacity and the status', async () => {
    renderDashboard();

    const card = await screen.findByTestId('today-summary');
    expect(within(card).getByRole('heading', { name: 'Today' })).toBeInTheDocument();
    expect(within(card).getByText('Monday, 7 December 2026')).toBeInTheDocument();
    expect(within(card).getByTestId('today-planned')).toHaveTextContent('6h');
    expect(within(card).getByTestId('today-completed')).toHaveTextContent('2h 15m');
    expect(within(card).getByTestId('today-remaining')).toHaveTextContent('3h 45m');
    expect(within(card).getByTestId('today-tasks')).toHaveTextContent('Tasks: 3 of 7 completed');
    expect(within(card).getByTestId('today-capacity')).toHaveTextContent('Capacity used: 75% of 8h');
    expect(within(card).getByTestId('workload-status')).toHaveTextContent('Balanced');
  });

  it.each(['Free', 'Balanced', 'Almost full', 'Full', 'Overloaded'] as const)('shows the %s workload status', async (status) => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ today: { ...makeDashboard().today, workload_status: status } }));
    renderDashboard();
    expect(await screen.findByTestId('workload-status')).toHaveTextContent(status);
  });

  it('links to the timetable and never shows an Add Task button', async () => {
    renderDashboard();
    const card = await screen.findByTestId('today-summary');
    expect(within(card).getByRole('link', { name: 'View timetable' })).toHaveAttribute('href', '/timetable');
    expect(within(card).queryAllByRole('button')).toHaveLength(0);
  });

  it('never shows a negative remaining time', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ today: { ...makeDashboard().today, remaining_minutes: -30 } }));
    renderDashboard();
    expect(await screen.findByTestId('today-remaining')).toHaveTextContent('0m');
  });
});

describe("Today's timetable", () => {
  it('lists the real items with time, duration, title, type, source, priority and status', async () => {
    renderDashboard();

    const exam = await screen.findByTestId('timeline-study-1');
    expect(within(exam).getByTestId('timeline-time')).toHaveTextContent('09:00–10:00');
    expect(within(exam).getByRole('heading', { name: 'Database normalization' })).toBeInTheDocument();
    expect(within(exam).getByTestId('timeline-tags')).toHaveTextContent('EXAM · AUTO · Pending');
    expect(within(exam).getByTestId('timeline-meta')).toHaveTextContent('60 minutes · Medium priority · Databases');

    const lecture = screen.getByTestId('timeline-event-7');
    expect(within(lecture).getByTestId('timeline-tags')).toHaveTextContent('FIXED · Lecture');
    expect(within(lecture).getByTestId('timeline-meta')).toHaveTextContent('60 minutes');
    expect(within(lecture).getByTestId('timeline-meta')).not.toHaveTextContent('priority');

    expect(within(screen.getByTestId('timeline-event-9')).getByTestId('timeline-tags')).toHaveTextContent('PROJECT · MANUAL · Pending');
    expect(within(screen.getByTestId('timeline-event-9')).getByTestId('timeline-meta')).toHaveTextContent('60 minutes · High priority · Capstone');
    expect(within(screen.getByTestId('timeline-event-10')).getByTestId('timeline-tags')).toHaveTextContent('SELF STUDY · MANUAL · Completed');
  });

  it('uses the category colours, fades completed work and marks missed and rescheduled work', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({
      today_timetable: [
        examItem, selfStudyItem,
        entry(makeItem({ id: 'study-3', title: 'Missed one', status: 'Missed', start_time: '15:00', end_time: '16:00' })),
        entry(makeItem({ id: 'study-4', title: 'Moved one', status: 'Rescheduled', start_time: '16:00', end_time: '17:00' })),
        lectureItem,
      ],
    }));
    renderDashboard();

    expect(within(await screen.findByTestId('timeline-study-1')).getByTestId('timeline-bar')).toHaveClass(CATEGORY_STYLE.exam_study.bar);
    expect(within(screen.getByTestId('timeline-event-10')).getByTestId('timeline-bar')).toHaveClass(CATEGORY_STYLE.self_study.bar);
    expect(within(screen.getByTestId('timeline-event-7')).getByTestId('timeline-bar')).toHaveClass(CATEGORY_STYLE.lecture.bar);
    expect(screen.getByTestId('timeline-event-10')).toHaveClass('opacity-60');
    expect(screen.getByTestId('timeline-study-1')).not.toHaveClass('opacity-60');
    expect(within(screen.getByTestId('timeline-study-3')).getByTestId('timeline-card')).toHaveClass('border-red-400');
    expect(within(screen.getByTestId('timeline-study-4')).getByTestId('timeline-card')).toHaveClass('border-dashed', 'border-orange-400');
    expect(within(screen.getByTestId('timeline-study-3')).getByTestId('timeline-tags')).toHaveTextContent('Missed');
    expect(within(screen.getByTestId('timeline-study-4')).getByTestId('timeline-tags')).toHaveTextContent('Rescheduled');
  });

  it('never shows the sleep period', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({
      today_timetable: [entry(makeItem({ id: 'event-99', title: 'Sleep', category: 'unavailable', event_type: 'unavailable', start_time: '00:00', end_time: '04:00', minutes: 240, is_work: false }), 'FIXED'), examItem],
    }));
    renderDashboard();

    const timeline = await screen.findByTestId('today-timeline');
    expect(within(timeline).queryByText(/sleep/i)).not.toBeInTheDocument();
    expect(timeline).not.toHaveTextContent('00:00');
    expect(timeline).not.toHaveTextContent('04:00');
    expect(screen.queryByText(/sleeping|sleep block/i)).not.toBeInTheDocument();
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(1);
  });

  it('shows the user clock format', async () => {
    renderDashboard();
    expect(within(await screen.findByTestId('timeline-study-1')).getByTestId('timeline-time')).toHaveTextContent('09:00–10:00');
  });

  it('says nothing is planned, without a sleep row or an add button', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ today_timetable: [], focus_items: [] }));
    renderDashboard();

    const empty = await screen.findByTestId('timeline-empty');
    expect(empty).toHaveTextContent('Nothing is planned for today.');
    expect(empty).toHaveTextContent('Open the Timetable tab to view or add work.');
    expect(screen.getByTestId('today-timeline')).not.toHaveTextContent(/sleep/i);
    expect(within(screen.getByTestId('today-timeline')).queryAllByRole('button')).toHaveLength(0);
  });

  it('links to the full timetable', async () => {
    renderDashboard();
    const link = await within(await screen.findByTestId('today-timeline')).findByRole('link', { name: 'View full timetable' });
    expect(link).toHaveAttribute('href', '/timetable');
  });
});

describe("Today's focus", () => {
  it('lists the unfinished tasks with type, time, duration, priority, related name and status', async () => {
    renderDashboard();

    const first = await screen.findByTestId('focus-study-1');
    expect(first).toHaveTextContent('Database normalization');
    expect(within(first).getByTestId('focus-meta')).toHaveTextContent('Exam · 09:00–10:00 · 60 minutes · High');
    expect(first).toHaveTextContent('Databases · Pending');
    expect(within(screen.getByTestId('focus-event-9')).getByTestId('focus-meta')).toHaveTextContent('Project · 14:00–15:00 · 60 minutes · Medium');
  });

  it('completes the real task and reloads every number', async () => {
    vi.mocked(timetableApi.complete).mockResolvedValue({ message: 'Marked as completed.', entry: null, progress: { type: 'exam', id: 1, name: 'Databases', actual_progress: 50 } as never });
    vi.mocked(dashboardApi.get).mockResolvedValueOnce(makeDashboard()).mockResolvedValue(makeDashboard({
      overall_progress: progress({ completed_tasks: 20, remaining_tasks: 22, completed_minutes: 795, remaining_minutes: 885, percentage: 47.32 }),
      focus_items: [focus({ id: 'event-9', title: 'Project research' })],
    }));
    renderDashboard();

    await user().click(await screen.findByRole('button', { name: 'Mark Database normalization as completed' }));

    await waitFor(() => expect(timetableApi.complete).toHaveBeenCalledWith('study-1'));
    await waitFor(() => expect(dashboardApi.get).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Databases: 50% done/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('overall-summary')).toHaveTextContent('20 of 42 tasks completed'));
    expect(screen.getByTestId('overall-percentage')).toHaveTextContent('47.3%');
    expect(screen.queryByTestId('focus-study-1')).not.toBeInTheDocument();
  });

  it('shows the error when completing fails', async () => {
    vi.mocked(timetableApi.complete).mockRejectedValue({ status: 422, message: 'Already completed.', errors: {} });
    renderDashboard();

    await user().click(await screen.findByRole('button', { name: 'Mark Database normalization as completed' }));

    expect(await screen.findByText('Already completed.')).toBeInTheDocument();
  });

  it('shows a lecture without a tick box', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ focus_items: [focus({ id: 'event-7', title: 'Database lecture', category: 'lecture', origin: 'FIXED', is_work: false, is_fixed: true, can_complete: false })] }));
    renderDashboard();

    const item = await screen.findByTestId('focus-event-7');
    expect(within(item).queryByRole('button')).not.toBeInTheDocument();
    expect(within(item).getByTestId('focus-meta')).toHaveTextContent('Lecture');
  });

  it('says when nothing is left', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ focus_items: [] }));
    renderDashboard();
    expect(await screen.findByTestId('focus-empty')).toHaveTextContent('Nothing left to do today.');
  });
});

describe('Overall progress', () => {
  it('shows the completed, total and remaining tasks and time with the percentage and status', async () => {
    renderDashboard();

    const card = await screen.findByTestId('overall-progress');
    expect(within(card).getByRole('heading', { name: 'Overall progress' })).toBeInTheDocument();
    expect(within(card).getByTestId('overall-summary')).toHaveTextContent('19 of 42 tasks completed');
    expect(within(card).getByTestId('overall-time-line')).toHaveTextContent('12h 15m completed · 28h planned · 15h 45m remaining');
    expect(within(card).getByTestId('overall-completed-time')).toHaveTextContent('12h 15m');
    expect(within(card).getByTestId('overall-total-time')).toHaveTextContent('28h');
    expect(within(card).getByTestId('overall-remaining-time')).toHaveTextContent('15h 45m');
    expect(within(card).getByTestId('overall-completed-count')).toHaveTextContent('19 tasks');
    expect(within(card).getByTestId('overall-total-count')).toHaveTextContent('42 tasks');
    expect(within(card).getByTestId('overall-remaining-count')).toHaveTextContent('23 tasks');
    expect(within(card).getByTestId('overall-percentage')).toHaveTextContent('43.8%');
    expect(within(card).getByTestId('overall-status')).toHaveTextContent('In progress');
  });

  it('has one accessible progress bar between 0 and 100', async () => {
    renderDashboard();

    const bar = await screen.findByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '44');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
    expect(screen.getByTestId('overall-bar-fill')).toHaveStyle({ width: '43.75%' });
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
  });

  it('keeps the numbers in range', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ overall_progress: progress({ percentage: 140, remaining_tasks: -2, remaining_minutes: -50, status: 'Completed' }) }));
    renderDashboard();

    const card = await screen.findByTestId('overall-progress');
    expect(within(card).getByTestId('overall-percentage')).toHaveTextContent('100%');
    expect(within(card).getByTestId('overall-bar-fill')).toHaveStyle({ width: '100%' });
    expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(within(card).getByTestId('overall-remaining-time')).toHaveTextContent('0m');
    expect(within(card).getByTestId('overall-remaining-count')).toHaveTextContent('0 tasks');

    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ overall_progress: progress({ percentage: -5 }) }));
    act(() => { window.dispatchEvent(new Event(SCHEDULE_CHANGED_EVENT)); });
    await waitFor(() => expect(screen.getByTestId('overall-percentage')).toHaveTextContent('0%'));
    expect(screen.getByTestId('overall-bar-fill')).toHaveStyle({ width: '0%' });
  });

  it.each([
    ['No work planned', 'bg-slate-300'],
    ['Not started', 'bg-sky-300'],
    ['In progress', 'bg-blue-600'],
    ['On track', 'bg-green-500'],
    ['Needs attention', 'bg-orange-500'],
    ['Behind', 'bg-red-500'],
    ['Completed', 'bg-emerald-700'],
  ] as const)('shows the %s status in its own colour', async (status, colour) => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ overall_progress: progress({ status }) }));
    renderDashboard();

    expect(await screen.findByTestId('overall-status')).toHaveTextContent(status);
    expect(screen.getByTestId('overall-bar-fill')).toHaveClass(colour);
  });

  it('asks to add work from the other tabs when nothing is planned, with links and no buttons', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({
      overall_progress: progress({ completed_tasks: 0, total_tasks: 0, remaining_tasks: 0, completed_minutes: 0, total_planned_minutes: 0, remaining_minutes: 0, percentage: 0, status: 'No work planned' }),
    }));
    renderDashboard();

    const empty = await screen.findByTestId('overall-empty');
    expect(empty).toHaveTextContent('No work planned yet.');
    expect(empty).toHaveTextContent('Add an exam, project, or self-study task from the relevant tab to start tracking.');
    expect(within(empty).getByRole('link', { name: 'Go to Exams' })).toHaveAttribute('href', '/exams');
    expect(within(empty).getByRole('link', { name: 'Go to Projects' })).toHaveAttribute('href', '/projects');
    expect(within(empty).getByRole('link', { name: 'Go to Self Study' })).toHaveAttribute('href', '/self-study');
    expect(screen.getByTestId('overall-percentage')).toHaveTextContent('0%');
    expect(screen.getByTestId('overall-status')).toHaveTextContent('No work planned');
    expect(within(screen.getByTestId('overall-progress')).queryAllByRole('button')).toHaveLength(0);
  });

  it('View all tasks opens the All Tasks page', async () => {
    renderDashboard();
    const link = await within(await screen.findByTestId('overall-progress')).findByRole('link', { name: 'View all tasks' });
    expect(link).toHaveAttribute('href', '/all-tasks');

    await user().click(link);

    expect(await screen.findByText('ALL TASKS OPENED')).toBeInTheDocument();
  });

  it('View timetable opens the Timetable page', async () => {
    renderDashboard();
    await user().click(within(await screen.findByTestId('today-summary')).getByRole('link', { name: 'View timetable' }));
    expect(await screen.findByText('TIMETABLE OPENED')).toBeInTheDocument();
  });

  it('shows the new numbers when work changes in another view', async () => {
    renderDashboard();
    await screen.findByTestId('overall-progress');
    expect(dashboardApi.get).toHaveBeenCalledTimes(1);

    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ overall_progress: progress({ completed_tasks: 21, remaining_tasks: 21, completed_minutes: 855, remaining_minutes: 825, percentage: 50.89 }) }));
    act(() => { window.dispatchEvent(new Event(SCHEDULE_CHANGED_EVENT)); });

    await waitFor(() => expect(screen.getByTestId('overall-summary')).toHaveTextContent('21 of 42 tasks completed'));
    expect(screen.getByTestId('overall-completed-time')).toHaveTextContent('14h 15m');
    expect(screen.getByTestId('overall-remaining-time')).toHaveTextContent('13h 45m');
    expect(screen.getByTestId('overall-percentage')).toHaveTextContent('50.9%');
  });
});

describe('Upcoming deadlines', () => {
  it('shows each deadline with type, date, days left, progress, status and a navigation link', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({
      upcoming_deadlines: [
        deadline({ type: 'project', id: 4, title: 'Capstone', date: '2026-12-05', time: null, days_remaining: -2, deadline_status: 'Overdue', progress: 20, link: '/projects/4', link_label: 'View project' }),
        deadline(),
        deadline({ type: 'fixed_event', id: 8, title: 'Dentist', date: '2026-12-12', time: '15:00', days_remaining: 5, deadline_status: 'Due within 7 days', progress: null, warning: false, link: '/calendar', link_label: 'View calendar' }),
        deadline({ type: 'self_study_plan', id: 6, title: 'Master Java', date: '2027-01-30', time: null, days_remaining: 54, deadline_status: 'Later', progress: 10, warning: false, link: '/self-study/plans/6', link_label: 'View self study' }),
      ],
    }));
    renderDashboard();

    const exam = await screen.findByTestId('deadline-exam-1');
    expect(exam).toHaveTextContent('Databases');
    expect(exam).toHaveTextContent('Exam · Wed, Dec 9 09:30 · 2 days left');
    expect(within(exam).getByTestId('deadline-status')).toHaveTextContent('Due within 3 days');
    expect(within(exam).getByTestId('deadline-progress')).toHaveTextContent('Progress 42%');
    expect(within(exam).getByRole('link', { name: 'View exam' })).toHaveAttribute('href', '/exams/1');

    const late = screen.getByTestId('deadline-project-4');
    expect(within(late).getByTestId('deadline-days')).toHaveTextContent('2 days overdue');
    expect(within(late).getByTestId('deadline-status')).toHaveTextContent('Overdue');
    expect(within(late).getByRole('link', { name: 'View project' })).toHaveAttribute('href', '/projects/4');

    const dentist = screen.getByTestId('deadline-fixed_event-8');
    expect(dentist).toHaveTextContent('Fixed event');
    expect(within(dentist).queryByTestId('deadline-progress')).not.toBeInTheDocument();
    expect(within(dentist).getByRole('link', { name: 'View calendar' })).toHaveAttribute('href', '/calendar');
    expect(within(screen.getByTestId('deadline-self_study_plan-6')).getByRole('link', { name: 'View self study' })).toHaveAttribute('href', '/self-study/plans/6');
  });

  it('shows Due today for a deadline today', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ upcoming_deadlines: [deadline({ days_remaining: 0, deadline_status: 'Due today' })] }));
    renderDashboard();
    const row = await screen.findByTestId('deadline-exam-1');
    expect(within(row).getByTestId('deadline-days')).toHaveTextContent('Today');
    expect(within(row).getByTestId('deadline-status')).toHaveTextContent('Due today');
  });

  it('says when there are none', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ upcoming_deadlines: [] }));
    renderDashboard();
    expect(await screen.findByTestId('deadlines-empty')).toHaveTextContent('No upcoming deadlines.');
  });
});

describe('Missed or overdue work', () => {
  it('lists missed and overdue work with its original date, time, type, status and a reschedule link', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ missed_items: [missedItem(), missedItem({ id: 'event-6', title: 'Overdue reading', category: 'self_study', status: 'Overdue', related_name: null, date: '2026-12-07' })] }));
    renderDashboard();

    const section = await screen.findByTestId('missed-work');
    expect(within(section).getByRole('heading', { name: 'Missed or overdue work' })).toBeInTheDocument();
    const first = within(section).getByTestId('missed-study-5');
    expect(first).toHaveTextContent('Missed revision');
    expect(first).toHaveTextContent('Exam · Sat, Dec 5 · 09:00–10:00 · 1h · Databases');
    expect(within(first).getByTestId('missed-status')).toHaveTextContent('Missed');
    expect(within(first).getByRole('link', { name: 'Reschedule' })).toHaveAttribute('href', '/timetable?date=2026-12-05');
    expect(within(within(section).getByTestId('missed-event-6')).getByTestId('missed-status')).toHaveTextContent('Overdue');
    expect(screen.queryByTestId('missed-empty')).not.toBeInTheDocument();
  });

  it('omits the reschedule link when the item cannot be rescheduled', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({ missed_items: [missedItem({ can_reschedule: false })] }));
    renderDashboard();
    expect(within(await screen.findByTestId('missed-study-5')).queryByRole('link', { name: 'Reschedule' })).not.toBeInTheDocument();
  });

  it('says you are up to date, and shows no section title, when nothing was missed', async () => {
    renderDashboard();

    expect(await screen.findByTestId('missed-empty')).toHaveTextContent('You are up to date.');
    expect(screen.queryByText('Missed or overdue work')).not.toBeInTheDocument();
  });
});

describe('Dashboard is read-only and has one progress card', () => {
  const fullDashboard = () => makeDashboard({ missed_items: [missedItem()] });

  it('has no Add or Create buttons, no Quick actions, no forms', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(fullDashboard());
    renderDashboard();
    await screen.findByTestId('overall-progress');

    expect(screen.queryAllByRole('button', { name: /\b(add|create|new)\b/i })).toHaveLength(0);
    expect(screen.queryAllByRole('link', { name: /\b(add|create|new)\b/i })).toHaveLength(0);
    expect(screen.queryByText(/quick actions?/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.querySelector('form')).toBeNull();
  });

  it('only shows navigation links to the other tabs', async () => {
    renderDashboard();
    const nav = await screen.findByRole('navigation', { name: 'Open a section' });

    expect(within(nav).getByRole('link', { name: 'View exams' })).toHaveAttribute('href', '/exams');
    expect(within(nav).getByRole('link', { name: 'View projects' })).toHaveAttribute('href', '/projects');
    expect(within(nav).getByRole('link', { name: 'View self study' })).toHaveAttribute('href', '/self-study');
    expect(within(nav).getByRole('link', { name: 'View calendar' })).toHaveAttribute('href', '/calendar');
    expect(screen.getAllByRole('link', { name: 'View timetable' })[0]).toHaveAttribute('href', '/timetable');
    expect(screen.getAllByRole('link', { name: 'View all tasks' })[0]).toHaveAttribute('href', '/all-tasks');
  });

  it('has exactly one progress card: no Exams, Projects, Self Study or Today progress', async () => {
    renderDashboard();
    await screen.findByTestId('overall-progress');

    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
    expect(screen.queryByText(/exams? progress/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/projects? progress/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/self[- ]study progress/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/today.s (work|progress)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/work progress/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: /progress/i })).toHaveLength(1);
  });

  it('uses no demo data and no localStorage', async () => {
    vi.mocked(dashboardApi.get).mockResolvedValue(makeDashboard({
      overall_progress: progress({ completed_tasks: 0, total_tasks: 0, remaining_tasks: 0, completed_minutes: 0, total_planned_minutes: 0, remaining_minutes: 0, percentage: 0, status: 'No work planned' }),
      today: { ...makeDashboard().today, planned_minutes: 0, completed_minutes: 0, remaining_minutes: 0, completed_tasks: 0, total_tasks: 0, workload_status: 'Free', capacity_used_percentage: 0 },
      today_timetable: [], focus_items: [], upcoming_deadlines: [], missed_items: [],
    }));
    renderDashboard();

    await screen.findByTestId('overall-empty');
    expect(dashboardApi.get).toHaveBeenCalled();
    expect(screen.queryByTestId('timeline-study-1')).not.toBeInTheDocument();
    expect(screen.queryByText('Database normalization')).not.toBeInTheDocument();
    expect(screen.getByTestId('today-tasks')).toHaveTextContent('0 of 0 completed');
    expect(window.localStorage.length).toBe(0);
  });
});
