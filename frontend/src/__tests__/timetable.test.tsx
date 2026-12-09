import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TimetablePage from '../pages/TimetablePage';
import { examApi } from '../services';
import { projectApi } from '../services/projectApi';
import { timetableApi } from '../services/timetableApi';
import { makeItem, makeLecture, makeWorkload } from '../test/calendarUtils';
import { renderPage } from '../test/utils';
import type { TimetableDay, TimetableEntry } from '../types/timetable';

vi.mock('../services', () => ({
  examApi: { list: vi.fn() },
  calendarApi: { deleteEvent: vi.fn() },
}));
vi.mock('../services/projectApi', () => ({ projectApi: { list: vi.fn() }, projectTaskApi: { list: vi.fn() } }));
vi.mock('../services/lessonApi', () => ({ lessonApi: { list: vi.fn() } }));
vi.mock('../services/timetableApi', () => ({
  timetableApi: { day: vi.fn(), createManual: vi.fn(), update: vi.fn(), complete: vi.fn(), uncomplete: vi.fn(), miss: vi.fn(), reschedule: vi.fn() },
}));
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 1, name: 'Nimal', email: 'n@x.co', timezone: 'UTC', clock_format: '12h' }, updateUser: vi.fn() }),
}));

const open = { can_complete: true, can_uncomplete: false, can_miss: true, can_reschedule: true, can_edit: false, can_delete: false };
const none = { can_complete: false, can_uncomplete: false, can_miss: false, can_reschedule: false, can_edit: false, can_delete: false };

const entry = (item: ReturnType<typeof makeItem>, origin: TimetableEntry['origin'], actions = open): TimetableEntry => ({ ...item, origin, actions });

function makeDay(entries: TimetableEntry[]): TimetableDay {
  return {
    date: '2026-12-08', timezone: 'UTC', now: '2026-12-08 10:00', entries, all_day: [],
    sleep_blocks: [{ date: '2026-12-08', start_time: '00:00', end_time: '04:00' }], free_slots: [{ date: '2026-12-08', start_time: '12:00', end_time: '15:00', minutes: 180 }],
    workload: makeWorkload(),
    summary: { total: entries.length, auto: 1, manual: 1, fixed: 1, completed: 0, missed: 0, rescheduled: 0, pending: 2, planned_minutes: 120, completed_minutes: 0 },
  };
}

const auto = entry(makeItem(), 'AUTO');
const manual = entry(makeItem({ id: 'event-9', source: 'calendar_event', source_id: 9, title: 'Practice joins', start_time: '13:00', end_time: '14:00', start_at: '2026-12-08 13:00', end_at: '2026-12-08 14:00' }), 'MANUAL', { ...open, can_edit: true, can_delete: true });
const lecture = entry(makeLecture(), 'FIXED', { ...none, can_miss: true });

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
  vi.mocked(examApi.list).mockResolvedValue([]);
  vi.mocked(projectApi.list).mockResolvedValue([]);
  vi.mocked(timetableApi.day).mockResolvedValue(makeDay([auto, manual, lecture]));
});
afterEach(() => vi.useRealTimers());

const user = () => userEvent.setup({ advanceTimers: () => {} });

describe('Timetable page', () => {
  it('shows auto, manual and fixed entries with their labels, and the protected sleep time', async () => {
    renderPage(<TimetablePage />);

    const a = await screen.findByTestId('entry-study-1');
    expect(within(a).getByTestId('origin-auto')).toBeInTheDocument();
    expect(within(screen.getByTestId('entry-event-9')).getByTestId('origin-manual')).toBeInTheDocument();
    expect(within(screen.getByTestId('entry-event-7')).getByTestId('origin-fixed')).toBeInTheDocument();
    expect(screen.getByTestId('sleep-row')).toHaveTextContent('Sleep');
    expect(screen.getByTestId('sleep-row')).toHaveTextContent('12:00 AM');
    expect(timetableApi.day).toHaveBeenCalledWith('2026-12-08');
  });

  it('shows times in the user clock format', async () => {
    renderPage(<TimetablePage />);
    expect(await screen.findByTestId('entry-study-1')).toHaveTextContent('9:00 AM');
  });

  it('completes an entry through the API and reloads the same data', async () => {
    vi.mocked(timetableApi.complete).mockResolvedValue({ message: 'Marked as completed.', entry: { ...auto, status: 'Completed' }, progress: { type: 'exam', id: 1, name: 'Databases', actual_progress: 50, expected_progress: 10, progress_status: 'Ahead' } });
    renderPage(<TimetablePage />);

    await user().click(within(await screen.findByTestId('entry-study-1')).getByRole('button', { name: /Complete/ }));

    await waitFor(() => expect(timetableApi.complete).toHaveBeenCalledWith('study-1'));
    await waitFor(() => expect(timetableApi.day).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/Databases: 50% done/)).toBeInTheDocument();
  });

  it('undoes a completed entry', async () => {
    vi.mocked(timetableApi.day).mockResolvedValue(makeDay([entry(makeItem({ status: 'Completed' }), 'AUTO', { ...none, can_uncomplete: true })]));
    vi.mocked(timetableApi.uncomplete).mockResolvedValue({ message: 'Marked as pending again.', entry: auto, progress: null });
    renderPage(<TimetablePage />);

    await user().click(within(await screen.findByTestId('entry-study-1')).getByRole('button', { name: 'Undo' }));

    await waitFor(() => expect(timetableApi.uncomplete).toHaveBeenCalledWith('study-1'));
  });

  it('marks an entry missed after confirming', async () => {
    vi.mocked(timetableApi.miss).mockResolvedValue({ message: 'Marked as missed.', entry: { ...auto, status: 'Missed' }, progress: null });
    renderPage(<TimetablePage />);
    const u = user();

    await u.click(within(await screen.findByTestId('entry-study-1')).getByRole('button', { name: 'Missed' }));
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mark as missed' }));

    await waitFor(() => expect(timetableApi.miss).toHaveBeenCalledWith('study-1', false));
  });

  it('reschedules an entry with the chosen date and time', async () => {
    vi.mocked(timetableApi.reschedule).mockResolvedValue({ message: 'Rescheduled.', entry: auto, progress: null });
    renderPage(<TimetablePage />);
    const u = user();

    await u.click(within(await screen.findByTestId('entry-study-1')).getByRole('button', { name: 'Reschedule' }));
    const dialog = screen.getByRole('dialog');
    await u.click(within(dialog).getByRole('button', { name: 'Reschedule' }));

    await waitFor(() => expect(timetableApi.reschedule).toHaveBeenCalledWith('study-1', expect.objectContaining({ scheduled_date: '2026-12-08', start_time: expect.any(String), end_time: expect.any(String) })));
  });

  it('adds a manual task through the timetable API', async () => {
    vi.mocked(timetableApi.createManual).mockResolvedValue({ entry: manual, auto_scheduled: false, message: 'Task added.' });
    renderPage(<TimetablePage />);
    const u = user();

    await u.click(await screen.findByRole('button', { name: /Add task/ }));
    await u.type(screen.getByLabelText('Title'), 'Practice joins');
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add task' }));

    await waitFor(() => expect(timetableApi.createManual).toHaveBeenCalledWith(expect.objectContaining({ title: 'Practice joins', date: '2026-12-08', event_type: 'self_study' })));
    await waitFor(() => expect(timetableApi.day).toHaveBeenCalledTimes(2));
  });

  it('shows the free slots the server suggests when a manual task overlaps something', async () => {
    vi.mocked(timetableApi.createManual).mockRejectedValue({
      status: 422, message: 'This time is already occupied by another event. Choose another time or let the system find the next available slot.', errors: {},
      data: { code: 'slot_occupied', suggestions: [{ date: '2026-12-08', start_time: '16:00', end_time: '17:00', minutes: 60, label: 'Same day after the busy time' }] },
    });
    renderPage(<TimetablePage />);
    const u = user();

    await u.click(await screen.findByRole('button', { name: /Add task/ }));
    await u.type(screen.getByLabelText('Title'), 'Practice joins');
    await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add task' }));

    expect(await screen.findByTestId('free-slot-picker')).toHaveTextContent('4:00 PM');
  });

  it('moves between days', async () => {
    renderPage(<TimetablePage />);
    await screen.findByTestId('entry-study-1');

    await user().click(screen.getByRole('button', { name: 'Next day' }));

    await waitFor(() => expect(timetableApi.day).toHaveBeenCalledWith('2026-12-09'));
  });
});
