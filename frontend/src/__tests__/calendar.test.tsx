import { createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarPage from '../pages/CalendarPage';
import { calendarApi, examApi } from '../services';
import { projectApi } from '../services/projectApi';
import { makeItem, makeLecture, makePayload, makeWorkload, WEEK } from '../test/calendarUtils';
import { renderPage } from '../test/utils';

vi.mock('../services', () => ({
  examApi: { list: vi.fn() },
  studySessionApi: { miss: vi.fn() },
  calendarApi: {
    get: vi.fn(), upcoming: vi.fn(), createEvent: vi.fn(), updateEvent: vi.fn(), deleteEvent: vi.fn(), rebalance: vi.fn(),
    rescheduleSession: vi.fn(), lock: vi.fn(), unlock: vi.fn(), saveSettings: vi.fn(), freeSlots: vi.fn(), resolveConflicts: vi.fn(),
  },
}));
vi.mock('../services/projectApi', () => ({ projectApi: { list: vi.fn() } }));
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 1, name: 'Nimal', email: 'n@x.co', timezone: 'UTC', clock_format: '24h' }, updateUser: vi.fn() }),
}));

const apiError = (message: string, data: Record<string, unknown>, status = 422) => ({ status, message, errors: {}, data: { message, ...data } });

function dropOn(column: HTMLElement, hour: number) {
  const ev = createEvent.drop(column);
  Object.defineProperty(ev, 'clientY', { value: hour * 48 }); // 48px per hour, jsdom rect.top = 0
  fireEvent(column, ev);
}

function drag(testId: string) {
  fireEvent.dragStart(screen.getByTestId(testId), { dataTransfer: { setData: vi.fn(), effectAllowed: '' } });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
  vi.mocked(examApi.list).mockResolvedValue([]);
  vi.mocked(projectApi.list).mockResolvedValue([]);
  vi.mocked(calendarApi.upcoming).mockResolvedValue([]);
  vi.mocked(calendarApi.get).mockResolvedValue(makePayload());
});
afterEach(() => vi.useRealTimers());

async function openPage(payload = makePayload(), view?: 'Day' | 'Month') {
  vi.mocked(calendarApi.get).mockResolvedValue(payload);
  const utils = renderPage(<CalendarPage />);
  await screen.findByRole('group', { name: 'Calendar view' });
  if (view) await userEvent.setup({ advanceTimers: () => {} }).click(screen.getByRole('button', { name: new RegExp(`^${view}$`, 'i') }));
  return utils;
}

describe('Calendar display', () => {
  it('shows a fixed lecture differently from flexible work', async () => {
    await openPage(makePayload({ events: [makeLecture(), makeItem()] }));
    const lecture = screen.getByTestId('event-event-7');
    const study = screen.getByTestId('event-study-1');
    expect(lecture).toHaveAttribute('data-kind', 'fixed');
    expect(study).toHaveAttribute('data-kind', 'flexible');
    expect(within(lecture).getByTestId('fixed-badge')).toBeInTheDocument();
    expect(within(study).getByTestId('flexible-badge')).toBeInTheDocument();
    expect(lecture.className).toContain('orange'); // lecture = orange
    expect(study.className).toContain('blue');     // exam study = blue
    expect(lecture.className).not.toBe(study.className);
  });

  it('shows lecture conflicts on the affected work', async () => {
    await openPage(makePayload({
      events: [makeLecture(), makeItem({ start_time: '19:30', end_time: '20:30', start_at: '2026-12-08 19:30', end_at: '2026-12-08 20:30', has_conflict: true, conflicts_with: [{ id: 'event-7', title: 'Database lecture' }] })],
    }));
    expect(within(screen.getByTestId('event-study-1')).getByText('Conflict')).toBeInTheDocument();
  });

  it('does not draw the sleep period on the calendar', async () => {
    await openPage();
    expect(screen.queryByTestId('sleep-block')).not.toBeInTheDocument();
    expect(screen.queryByText(/Sleep 00:00–04:00/)).not.toBeInTheDocument();
  });

  it('a lecture-free day shows its free work periods', async () => {
    await openPage(makePayload({ free_slots: [{ date: '2026-12-08', start_time: '04:00', end_time: '24:00', minutes: 1200 }] }), 'Day');
    expect(await screen.findByText(/04:00–24:00 · 20h/)).toBeInTheDocument();
  });

  it('a lecture day shows free time before and after the lecture', async () => {
    await openPage(makePayload({
      events: [makeLecture()],
      free_slots: [
        { date: '2026-12-08', start_time: '04:00', end_time: '18:45', minutes: 885 },
        { date: '2026-12-08', start_time: '21:15', end_time: '24:00', minutes: 165 },
      ],
    }), 'Day');
    const periods = await screen.findAllByTestId('free-period');
    expect(periods.map((p) => p.textContent)).toEqual([expect.stringContaining('04:00–18:45'), expect.stringContaining('21:15–24:00')]);
    expect(screen.getByText(/Database lecture · 19:00–21:00/)).toBeInTheDocument();
  });

  it('shows the daily workload status', async () => {
    await openPage(makePayload({ workload: WEEK.map((date) => makeWorkload({ date, daily_status: 'Almost full', workload_percentage: 80 })) }));
    expect(screen.getAllByTestId('daily-status')[0]).toHaveTextContent('Almost full');
  });

  it('warns about an overloaded day', async () => {
    await openPage(makePayload({ workload: [makeWorkload({ date: '2026-12-08', daily_status: 'Overloaded', is_overloaded: true, workload_percentage: 140 })] }));
    expect(screen.getByTestId('overload-warning')).toHaveTextContent('This day is overloaded. Flexible work has been moved to the next available slots.');
  });

  it('shows no demo data when there is nothing scheduled', async () => {
    await openPage();
    expect(screen.queryByTestId(/^event-(study|project|event|exam|deadline)-/)).not.toBeInTheDocument();
    expect(screen.getByText('Nothing is scheduled yet.')).toBeInTheDocument();
  });

  it('lists upcoming work', async () => {
    vi.mocked(calendarApi.upcoming).mockResolvedValue([makeItem({ title: 'Read chapter 4' })]);
    await openPage();
    expect(await screen.findByText('Read chapter 4')).toBeInTheDocument();
  });

  it('shows the colour legend', async () => {
    await openPage();
    const legend = screen.getByTestId('event-legend');
    for (const t of ['Lecture', 'Exam study', 'Exam revision', 'Project work', 'Project review', 'Past paper', 'Fixed appointment', 'Unavailable']) {
      expect(within(legend).getByText(t)).toBeInTheDocument();
    }
  });
});

describe('Adding events', () => {
  async function openLectureForm() {
    const user = userEvent.setup({ advanceTimers: () => {} });
    await openPage();
    await user.click(screen.getByRole('button', { name: 'Add lecture' }));
    return user;
  }

  it('shows the conflicting work in a modal before saving', async () => {
    vi.mocked(calendarApi.createEvent).mockResolvedValue({
      event: null, dry_run: true,
      conflicts: { movable: [{ source: 'study_session', id: 1, title: 'SQL study', type: 'Study', date: '2026-12-08', start_time: '19:00', end_time: '20:00', minutes: 60, status: 'Pending', is_fixed: false, is_locked: false }], blocked: [], preserved: [] },
    });
    const user = await openLectureForm();
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const modal = await screen.findByTestId('conflict-modal');
    expect(within(modal).getByText('SQL study')).toBeInTheDocument();
    expect(modal).toHaveTextContent('This event conflicts with existing work. Move the affected work automatically?');
    expect(calendarApi.createEvent).toHaveBeenCalledTimes(1);
    expect(vi.mocked(calendarApi.createEvent).mock.calls[0][0]).toMatchObject({ dry_run: true, event_type: 'lecture', is_fixed: true });
  });

  const conflicts = { movable: [{ source: 'study_session' as const, id: 1, title: 'SQL study', type: 'Study', date: '2026-12-08', start_time: '19:00', end_time: '20:00', minutes: 60, status: 'Pending', is_fixed: false, is_locked: false }], blocked: [], preserved: [] };

  it('"Move affected work" saves with conflict_action=move and shows the reschedule summary', async () => {
    vi.mocked(calendarApi.createEvent)
      .mockResolvedValueOnce({ event: null, dry_run: true, conflicts })
      .mockResolvedValueOnce({
        event: makeLecture(), message: '1 session was moved',
        summary: {
          moved: [{ status: 'moved', title: 'SQL study', minutes: 60, reason: 'Lecture conflict', from: { date: '2026-12-08', start_time: '19:00', end_time: '20:00' }, to: { date: '2026-12-08', start_time: '21:15', end_time: '22:15' }, affected: { type: 'exam', id: 1, name: 'Databases' } }],
          unresolved: [], preserved: [], blocked: [], moved_count: 1, message: null, overload_warning: false,
          notice: 'This work was moved because a lecture was scheduled at that time.',
        },
      });
    const user = await openLectureForm();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Move affected work' }));

    expect(vi.mocked(calendarApi.createEvent).mock.calls[1][0]).toMatchObject({ conflict_action: 'move', event_type: 'lecture' });
    const summary = await screen.findByTestId('reschedule-summary');
    expect(summary).toHaveTextContent('This work was moved because a lecture was scheduled at that time.');
    expect(summary).toHaveTextContent('1 session was moved');
    expect(summary).toHaveTextContent('SQL study');
    expect(summary).toHaveTextContent('21:15–22:15');
  });

  it('Cancel keeps the old schedule: nothing is saved', async () => {
    vi.mocked(calendarApi.createEvent).mockResolvedValue({ event: null, dry_run: true, conflicts });
    const user = await openLectureForm();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const modal = await screen.findByTestId('conflict-modal');
    await user.click(within(modal).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByTestId('conflict-modal')).not.toBeInTheDocument());
    expect(calendarApi.createEvent).toHaveBeenCalledTimes(1); // only the preview, never a real save
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('"Keep the conflict" saves the event and lets the user decide', async () => {
    vi.mocked(calendarApi.createEvent)
      .mockResolvedValueOnce({ event: null, dry_run: true, conflicts })
      .mockResolvedValueOnce({ event: makeLecture(), conflicts });
    const user = await openLectureForm();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: /Keep the conflict/ }));
    expect(vi.mocked(calendarApi.createEvent).mock.calls[1][0]).toMatchObject({ conflict_action: 'keep' });
  });

  it('a new task cannot be added over occupied time and free slots are suggested', async () => {
    vi.mocked(calendarApi.createEvent).mockRejectedValue(apiError(
      'This time is already occupied by another event. Choose another time or let the system find the next available slot.',
      { code: 'slot_occupied', suggestions: [
        { date: '2026-12-08', start_time: '21:15', end_time: '22:15', minutes: 60, label: 'Same day after the busy time' },
        { date: '2026-12-09', start_time: '08:00', end_time: '09:00', minutes: 60, label: 'Next available day' },
      ] },
    ));
    const user = userEvent.setup({ advanceTimers: () => {} });
    await openPage();
    await user.click(screen.getByRole('button', { name: 'Add work task' }));
    await user.type(screen.getByLabelText(/Title/), 'Project report');
    await user.click(screen.getByLabelText('I will pick the time'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/This time is already occupied by another event/)).toBeInTheDocument();
    const picker = screen.getByTestId('free-slot-picker');
    expect(within(picker).getByText('Same day after the busy time')).toBeInTheDocument();
    expect(within(picker).getByText('Next available day')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Let the system find the next available slot' })).toBeInTheDocument();

    // picking a suggestion fills the time (it is only saved when the user presses Save)
    await user.click(within(picker).getByText('Next available day'));
    expect(screen.getByLabelText(/Start/)).toHaveValue('08:00');
  });

  it('a task without a fixed time is sent for automatic scheduling', async () => {
    vi.mocked(calendarApi.createEvent).mockResolvedValue({ event: makeItem({ id: 'event-9', source: 'calendar_event' }), auto_scheduled: true, message: 'Scheduled in the next free slot.' });
    const user = userEvent.setup({ advanceTimers: () => {} });
    await openPage();
    await user.click(screen.getByRole('button', { name: 'Add work task' }));
    await user.type(screen.getByLabelText(/Title/), 'Read chapter 4');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calendarApi.createEvent).toHaveBeenCalled());
    expect(vi.mocked(calendarApi.createEvent).mock.calls[0][0]).toMatchObject({ auto_schedule: true, estimated_minutes: 60, event_type: 'study' });
  });

  it('clicking an empty time slot offers the add options', async () => {
    await openPage();
    const column = screen.getByTestId('day-column-2026-12-09');
    fireEvent.click(column, { clientY: 9 * 48 });
    const dialog = await screen.findByRole('dialog');
    for (const t of ['Add fixed event', 'Add lecture', 'Add exam study', 'Add project work', 'Add revision', 'Add past paper', 'Add unavailable time']) {
      expect(within(dialog).getByRole('button', { name: t })).toBeInTheDocument();
    }
  });
});

describe('Past time is locked', () => {
  it('refuses to add anything to a time that has already passed', async () => {
    await openPage(); // "now" is 2026-12-08 10:00
    fireEvent.click(screen.getByTestId('day-column-2026-12-08'), { clientY: 9 * 48 });
    expect(await screen.findByText(/already passed/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('still allows a time later today', async () => {
    await openPage();
    fireEvent.click(screen.getByTestId('day-column-2026-12-08'), { clientY: 15 * 48 });
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('refuses a drop on a time that has already passed', async () => {
    await openPage(makePayload({ events: [makeItem()] }));
    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-08'), 8);
    expect(await screen.findByText(/already passed/)).toBeInTheDocument();
    expect(calendarApi.rescheduleSession).not.toHaveBeenCalled();
  });

  it('shades the part of today that is over', async () => {
    await openPage();
    expect(screen.getAllByTestId('past-overlay').length).toBeGreaterThan(0);
  });
});

describe('Dragging', () => {
  const study = () => makeItem();

  it('rejects dragging a task into sleep time', async () => {
    await openPage(makePayload({ events: [study()] }));
    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-09'), 1); // 01:00
    expect(await screen.findByText(/sleep period/)).toBeInTheDocument();
    expect(calendarApi.rescheduleSession).not.toHaveBeenCalled();
  });

  it('rejects dragging a task over a fixed event', async () => {
    await openPage(makePayload({ events: [study(), makeLecture()] }));
    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-08'), 19.5);
    expect(await screen.findByText(/already occupied by a fixed event/)).toBeInTheDocument();
    expect(calendarApi.rescheduleSession).not.toHaveBeenCalled();
  });

  it('saves a valid move through the API and refreshes upcoming work', async () => {
    vi.mocked(calendarApi.rescheduleSession).mockResolvedValue(undefined);
    vi.mocked(calendarApi.upcoming).mockResolvedValueOnce([makeItem({ title: 'SQL study', start_time: '09:00' })]).mockResolvedValue([makeItem({ title: 'SQL study', date: '2026-12-10', start_time: '14:00', end_time: '15:00' })]);
    await openPage(makePayload({ events: [study()] }));
    expect(await screen.findByText(/09:00–10:00 · Exam study/)).toBeInTheDocument();

    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-10'), 14);
    await waitFor(() => expect(calendarApi.rescheduleSession).toHaveBeenCalledWith('study_session', 1, { scheduled_date: '2026-12-10', start_time: '14:00', end_time: '15:00' }));
    expect(await screen.findByText(/14:00–15:00 · Exam study/)).toBeInTheDocument(); // upcoming re-read after the move
    expect(calendarApi.upcoming).toHaveBeenCalledTimes(2);
  });

  it('allows work to end exactly at midnight (24:00) but never to run past it into sleep time', async () => {
    vi.mocked(calendarApi.rescheduleSession).mockResolvedValue(undefined);
    await openPage(makePayload({ events: [makeItem()] }));

    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-10'), 23.5); // 23:30 + 60 min would end at 00:30
    expect(await screen.findByText(/run past midnight/)).toBeInTheDocument();
    expect(calendarApi.rescheduleSession).not.toHaveBeenCalled();

    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-10'), 23); // 23:00-24:00 is the last hour of the work day
    await waitFor(() => expect(calendarApi.rescheduleSession).toHaveBeenCalledWith('study_session', 1, { scheduled_date: '2026-12-10', start_time: '23:00', end_time: '24:00' }));
  });

  it('refuses the 03:45 boundary but accepts 04:00 sharp', async () => {
    vi.mocked(calendarApi.rescheduleSession).mockResolvedValue(undefined);
    await openPage(makePayload({ events: [makeItem()] }));

    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-10'), 3.75);
    expect(await screen.findByText(/sleep period/)).toBeInTheDocument();
    expect(calendarApi.rescheduleSession).not.toHaveBeenCalled();

    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-10'), 4);
    await waitFor(() => expect(calendarApi.rescheduleSession).toHaveBeenCalledWith('study_session', 1, expect.objectContaining({ start_time: '04:00', end_time: '05:00' })));
  });

  it('asks for confirmation before a move that overloads the day', async () => {
    vi.mocked(calendarApi.rescheduleSession)
      .mockRejectedValueOnce(apiError('Moving this work here makes the day overloaded. Confirm to continue.', { code: 'overload_confirmation_required', workload: makeWorkload({ daily_planned_minutes: 540, capacity_minutes: 480 }) }, 409))
      .mockResolvedValueOnce(undefined);
    await openPage(makePayload({ events: [study()] }));
    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-10'), 14);

    const warning = await screen.findByTestId('conflict-warning');
    expect(warning).toHaveTextContent('overloaded');
    await userEvent.setup({ advanceTimers: () => {} }).click(within(warning).getByRole('button', { name: 'Move anyway' }));
    await waitFor(() => expect(calendarApi.rescheduleSession).toHaveBeenLastCalledWith('study_session', 1, expect.objectContaining({ confirm_overload: true })));
  });

  it('dragging a fixed event asks first and lists the affected work', async () => {
    vi.mocked(calendarApi.updateEvent)
      .mockRejectedValueOnce(apiError('This is a fixed event. Confirm to move it.', {
        code: 'fixed_move_confirmation_required',
        conflicts: { movable: [{ source: 'study_session', id: 1, title: 'SQL study', type: 'Study', date: '2026-12-09', start_time: '20:00', end_time: '21:00', minutes: 60, status: 'Pending', is_fixed: false, is_locked: false }], blocked: [], preserved: [] },
      }, 409))
      .mockResolvedValueOnce({ event: makeLecture() });
    await openPage(makePayload({ events: [makeLecture()] }));
    drag('event-event-7');
    dropOn(screen.getByTestId('day-column-2026-12-09'), 20);

    const warning = await screen.findByTestId('conflict-warning');
    expect(warning).toHaveTextContent('Fixed events are never moved automatically');
    expect(within(warning).getByText(/SQL study/)).toBeInTheDocument();
    await userEvent.setup({ advanceTimers: () => {} }).click(within(warning).getByRole('button', { name: /Move event and move affected work/ }));
    await waitFor(() => expect(calendarApi.updateEvent).toHaveBeenLastCalledWith(7, expect.objectContaining({ confirmed: true, conflict_action: 'move' })));
  });

  it('shows free slots when the server refuses an occupied time', async () => {
    vi.mocked(calendarApi.rescheduleSession).mockRejectedValue(apiError('This time is already occupied by another event. Choose another time or let the system find the next available slot.', {
      code: 'slot_occupied', suggestions: [{ date: '2026-12-10', start_time: '16:00', end_time: '17:00', minutes: 60, label: 'Same day after the busy time' }],
    }));
    await openPage(makePayload({ events: [study()] }));
    drag('event-study-1');
    dropOn(screen.getByTestId('day-column-2026-12-10'), 14);
    expect(await screen.findByTestId('free-slot-picker')).toHaveTextContent('16:00–17:00');
  });
});

describe('Rebalance', () => {
  it('shows the reschedule summary of moved tasks', async () => {
    vi.mocked(calendarApi.rebalance).mockResolvedValue({
      message: '', summary: {
        moved: [{ status: 'moved', title: 'Low topic', minutes: 60, reason: 'Overloaded day', from: { date: '2026-12-08', start_time: '12:00', end_time: '13:00' }, to: { date: '2026-12-09', start_time: '08:00', end_time: '09:00' }, affected: { type: 'exam', id: 1, name: 'Databases' } }],
        unresolved: [], preserved: [], blocked: [], moved_count: 1, message: null, overload_warning: false,
        notice: 'This day is overloaded. Flexible work has been moved to the next available slots.',
      },
    });
    await openPage();
    await userEvent.setup({ advanceTimers: () => {} }).click(screen.getByRole('button', { name: 'Rebalance' }));
    const summary = await screen.findByTestId('reschedule-summary');
    expect(summary).toHaveTextContent('Low topic');
    expect(summary).toHaveTextContent('Overloaded day');
  });

  it('explains when work cannot fit before the deadline', async () => {
    vi.mocked(calendarApi.rebalance).mockResolvedValue({
      message: '', summary: {
        moved: [], preserved: [], blocked: [], moved_count: 0, message: null, notice: null, overload_warning: true,
        unresolved: [{ status: 'unresolved', title: 'SQL study', minutes: 60, reason: 'Overloaded day', from: { date: '2026-12-08', start_time: '09:00', end_time: '10:00' }, to: null, affected: { type: 'exam', id: 1, name: 'Databases' }, remaining_work_minutes: 60, available_minutes: 20, required_additional_minutes_per_day: 40 }],
      },
    });
    await openPage();
    await userEvent.setup({ advanceTimers: () => {} }).click(screen.getByRole('button', { name: 'Rebalance' }));
    const summary = await screen.findByTestId('reschedule-summary');
    expect(summary).toHaveTextContent('Your remaining work cannot fit into the available time before the deadline.');
    expect(summary).toHaveTextContent('Databases');
    expect(summary).toHaveTextContent('Remaining work 1h');
    expect(summary).toHaveTextContent('available 20m');
  });
});

describe('Event details', () => {
  it('shows the full details and the reschedule reason', async () => {
    await openPage(makePayload({ events: [makeItem({ title: 'SQL study moved', reschedule_reason: 'Lecture conflict', original: { date: '2026-12-08', start_time: '19:00', end_time: '20:00' }, lesson: { id: 1, title: 'Joins' } })] }));
    await userEvent.setup({ advanceTimers: () => {} }).click(screen.getByTestId('event-study-1'));
    const details = await screen.findByTestId('event-details');
    expect(details).toHaveTextContent('Exam study');
    expect(details).toHaveTextContent('Databases');
    expect(details).toHaveTextContent('Joins');
    expect(details).toHaveTextContent('Flexible');
    expect(details).toHaveTextContent('Moved: Lecture conflict');
  });
});
