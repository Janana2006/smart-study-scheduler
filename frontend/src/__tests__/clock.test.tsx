import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardLiveTimeHeader } from '../components/clock/DashboardLiveTimeHeader';
import { Layout } from '../components/Layout';
import { NavbarClock } from '../components/clock/NavbarClock';
import { useCurrentTime } from '../hooks/useCurrentTime';
import SettingsPage from '../pages/SettingsPage';
import { calendarApi } from '../services';
import { SCHEDULE_CHANGED_EVENT, calendarApi as clockApi } from '../services/calendarApi';
import { makeNow, makeWorkload } from '../test/calendarUtils';
import { renderPage } from '../test/utils';
import type { CalendarItem } from '../types/calendar';
import { deriveNowState, formatClock, formatCompact, formatCountdown, formatHM, inSleep, zonedParts } from '../utils/time';

vi.mock('../services/calendarApi', () => ({
  SCHEDULE_CHANGED_EVENT: 'examtrack:schedule-changed',
  notifyScheduleChanged: vi.fn(),
  calendarApi: { now: vi.fn() },
}));
vi.mock('../services', () => ({ calendarApi: { saveSettings: vi.fn() } }));

const updateUser = vi.fn();
let authUser: Record<string, unknown> = { id: 1, name: 'Nimal', email: 'n@x.co', timezone: 'UTC', clock_format: '24h' };
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: authUser, loading: false, logout: vi.fn(), updateUser }) }));

const at = (iso: string) => vi.setSystemTime(new Date(iso));
type Today = Pick<CalendarItem, 'id' | 'title' | 'event_type' | 'category' | 'is_fixed' | 'status' | 'start_at' | 'end_at' | 'is_work'>;
const items: Record<'lecture' | 'study', Today> = {
  lecture: { id: 'event-7', title: 'Database lecture', event_type: 'lecture', category: 'lecture', is_fixed: true, status: 'Pending', start_at: '2026-12-08 19:00', end_at: '2026-12-08 21:00', is_work: false },
  study: { id: 'study-1', title: 'SQL study', event_type: 'study', category: 'exam_study', is_fixed: false, status: 'Pending', start_at: '2026-12-08 09:00', end_at: '2026-12-08 10:00', is_work: true },
};

beforeEach(() => {
  vi.clearAllMocks();
  authUser = { id: 1, name: 'Nimal', email: 'n@x.co', timezone: 'UTC', clock_format: '24h' };
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  at('2026-12-08T10:00:00Z');
  vi.mocked(clockApi.now).mockResolvedValue(makeNow({ today_items: [items.study, items.lecture] }));
});
afterEach(() => vi.useRealTimers());

const tick = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); await Promise.resolve(); });

describe('time utilities', () => {
  it('reads wall-clock parts in a timezone', () => {
    expect(zonedParts(new Date('2026-12-07T20:00:00Z'), 'Asia/Colombo')).toEqual({ date: '2026-12-08', hour: 1, minute: 30, second: 0 });
  });
  it('formats 24-hour and 12-hour clocks', () => {
    const p = { date: '2026-12-08', hour: 19, minute: 5, second: 9 };
    expect(formatClock(p, '24h')).toBe('19:05:09');
    expect(formatClock(p, '12h')).toBe('7:05:09 PM');
    expect(formatClock({ ...p, hour: 0 }, '12h')).toBe('12:05:09 AM');
    expect(formatHM('13:30', '12h')).toBe('1:30 PM');
    expect(formatCompact(p, '24h')).toBe('19:05 • Tue 8 Dec');
    expect(formatCountdown(2 * 3600 + 5 * 60 + 9)).toBe('2h 05m 09s');
  });
  it('knows the sleep window', () => {
    expect(inSleep(60, { start: '00:00', end: '04:00' })).toBe(true);
    expect(inSleep(240, { start: '00:00', end: '04:00' })).toBe(false);
    expect(inSleep(23 * 60 + 30, { start: '23:00', end: '06:00' })).toBe(true);
  });
  it('derives break and free states', () => {
    const sleep = { start: '00:00', end: '04:00' };
    const p = (h: number, m: number) => ({ date: '2026-12-08', hour: h, minute: m, second: 0 });
    expect(deriveNowState([items.study], p(10, 5), sleep).kind).toBe('break'); // 5 minutes after a session
    expect(deriveNowState([items.study], p(15, 0), sleep).kind).toBe('free');
  });
});

describe('Dashboard live time header', () => {
  it('renders at the top of the dashboard with a live clock that updates every second', async () => {
    render(<DashboardLiveTimeHeader />);
    expect(screen.getByTestId('live-clock-time')).toHaveTextContent('10:00:00');
    await tick(1000);
    expect(screen.getByTestId('live-clock-time')).toHaveTextContent('10:00:01');
    await tick(4000);
    expect(screen.getByTestId('live-clock-time')).toHaveTextContent('10:00:05');
  });

  it('shows the correct date and timezone', async () => {
    at('2026-12-07T20:00:00Z');
    vi.mocked(clockApi.now).mockResolvedValue(makeNow({ timezone: 'Asia/Colombo' }));
    render(<DashboardLiveTimeHeader />);
    await waitFor(() => expect(screen.getByTestId('live-clock-zone')).toHaveTextContent('Asia/Colombo'));
    expect(screen.getByTestId('live-clock-time')).toHaveTextContent('01:30');
    expect(screen.getByTestId('live-clock-date')).toHaveTextContent('Tuesday 8 December 2026');
  });

  it('shows "Sleeping" between 00:00 and 04:00', async () => {
    at('2026-12-08T01:00:00Z');
    render(<DashboardLiveTimeHeader />);
    expect(await screen.findByTestId('current-status')).toHaveTextContent('Sleeping');
    expect(screen.getAllByTestId('timeline-sleep').length).toBeGreaterThan(0);
  });

  it('shows the lecture title during a lecture', async () => {
    at('2026-12-08T19:30:00Z');
    render(<DashboardLiveTimeHeader />);
    const badge = await screen.findByTestId('current-status');
    expect(badge).toHaveTextContent('In lecture: Database lecture');
    expect(badge).toHaveAttribute('data-kind', 'lecture');
  });

  it('shows the working session title and "Free time" when nothing is scheduled', async () => {
    at('2026-12-08T09:30:00Z');
    const { unmount } = render(<DashboardLiveTimeHeader />);
    expect(await screen.findByTestId('current-status')).toHaveTextContent('Working: SQL study');
    unmount();

    at('2026-12-08T14:00:00Z');
    render(<DashboardLiveTimeHeader />);
    expect(await screen.findByTestId('current-status')).toHaveTextContent('Free time');
  });

  it('shows the next event with a countdown', async () => {
    at('2026-12-08T17:00:00Z');
    render(<DashboardLiveTimeHeader />);
    const next = await screen.findByTestId('next-event');
    expect(next).toHaveTextContent('Database lecture');
    expect(next).toHaveTextContent('Lecture');
    expect(screen.getByTestId('next-countdown')).toHaveTextContent('2h 00m 00s');
    await tick(3000);
    expect(screen.getByTestId('next-countdown')).toHaveTextContent('1h 59m 57s');
  });

  it('updates the status automatically when a lecture starts and ends, without a refresh', async () => {
    at('2026-12-08T18:59:50Z');
    render(<DashboardLiveTimeHeader />);
    await screen.findByTestId('current-status');
    expect(screen.getByTestId('current-status')).not.toHaveTextContent('In lecture');
    await tick(11_000);
    expect(screen.getByTestId('current-status')).toHaveTextContent('In lecture: Database lecture');
    expect(clockApi.now).toHaveBeenCalledTimes(1); // no extra API call needed

    at('2026-12-08T20:59:50Z');
    await tick(11_000);
    expect(screen.getByTestId('current-status')).not.toHaveTextContent('In lecture');
  });

  it('reloads after an event is created, moved or deleted, and as a safety refresh every minute', async () => {
    render(<DashboardLiveTimeHeader />);
    await screen.findByTestId('current-status');
    expect(clockApi.now).toHaveBeenCalledTimes(1);

    await act(async () => { window.dispatchEvent(new Event(SCHEDULE_CHANGED_EVENT)); await Promise.resolve(); });
    expect(clockApi.now).toHaveBeenCalledTimes(2);

    await tick(60_000);
    expect(vi.mocked(clockApi.now).mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('still shows the clock and date when the schedule cannot be loaded', async () => {
    vi.mocked(clockApi.now).mockRejectedValue(new Error('offline'));
    render(<DashboardLiveTimeHeader />);
    expect(await screen.findByTestId('schedule-unavailable')).toHaveTextContent('Schedule unavailable');
    expect(screen.getByTestId('live-clock-time')).toHaveTextContent('10:00:00');
    expect(screen.getByTestId('live-clock-date')).toBeInTheDocument();
  });

  it("shows today's workload status and the timeline with a moving now marker", async () => {
    vi.mocked(clockApi.now).mockResolvedValue(makeNow({ today_items: [items.study, items.lecture], today_workload: makeWorkload({ daily_status: 'Almost full', workload_percentage: 80 }) }));
    render(<DashboardLiveTimeHeader />);
    const workload = await screen.findByTestId('today-workload');
    expect(within(workload).getByTestId('daily-status')).toHaveTextContent('Almost full');

    expect(screen.getAllByTestId('timeline-segment')).toHaveLength(2);
    expect(screen.getAllByTestId('timeline-sleep')).toHaveLength(1);
    const before = screen.getByTestId('timeline-now').getAttribute('style');
    await tick(10 * 60 * 1000);
    expect(screen.getByTestId('timeline-now').getAttribute('style')).not.toBe(before);
  });

  it('stops its timer when it unmounts', async () => {
    const { unmount } = render(<DashboardLiveTimeHeader />);
    await screen.findByTestId('current-status');
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('uses the 12-hour format when the user chose it', async () => {
    vi.mocked(clockApi.now).mockResolvedValue(makeNow({ clock_format: '12h' }));
    at('2026-12-08T19:05:09Z');
    render(<DashboardLiveTimeHeader />);
    await waitFor(() => expect(screen.getByTestId('live-clock-time')).toHaveTextContent('7:05:09 PM'));
  });
});

describe('Navbar clock', () => {
  it('shows a compact clock on every page except the dashboard header page', () => {
    for (const route of ['/exams/1', '/projects', '/calendar', '/lectures', '/settings']) {
      const { unmount } = renderPage(<Layout />, { route });
      expect(screen.getByTestId('navbar-clock')).toBeInTheDocument();
      unmount();
    }
    const { unmount } = renderPage(<Layout />, { route: '/dashboard' });
    expect(screen.queryByTestId('navbar-clock')).not.toBeInTheDocument(); // the big header is the clock there
    unmount();
  });

  it('is readable on a small screen: compact text, no seconds', () => {
    render(<NavbarClock user={{ timezone: 'UTC', clock_format: '24h' }} />);
    const clock = screen.getByTestId('navbar-clock');
    expect(clock).toHaveTextContent('10:00 • Tue 8 Dec');
    expect(clock.textContent).not.toMatch(/\d:\d\d:\d\d/);
  });

  it('shows the same time as the dashboard clock (shared hook)', async () => {
    function Both() {
      const { parts } = useCurrentTime('UTC');
      return <span data-testid="hook">{formatClock(parts, '24h')}</span>;
    }
    render(<><NavbarClock user={{ timezone: 'UTC' }} /><DashboardLiveTimeHeader /><Both /></>);
    await tick(61_000);
    const hhmm = screen.getByTestId('hook').textContent!.slice(0, 5);
    expect(screen.getByTestId('navbar-clock').textContent).toContain(hhmm);
    expect(screen.getByTestId('live-clock-time').textContent).toContain(hhmm);
  });
});

describe('12-hour / 24-hour setting', () => {
  it('toggling saves the choice for the user and updates the clocks', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.mocked(calendarApi.saveSettings).mockResolvedValue({ id: 1, name: 'Nimal', email: 'n@x.co', clock_format: '12h' });
    renderPage(<SettingsPage />);

    expect(screen.getByRole('button', { name: '24-hour' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: '12-hour' }));
    await waitFor(() => expect(calendarApi.saveSettings).toHaveBeenCalledWith({ clock_format: '12h' }));
    expect(updateUser).toHaveBeenCalledWith(expect.objectContaining({ clock_format: '12h' }));
    expect(screen.getByRole('button', { name: '12-hour' })).toHaveAttribute('aria-pressed', 'true');

    authUser = { ...authUser, clock_format: '12h' };
    render(<NavbarClock user={authUser} />);
    expect(screen.getAllByTestId('navbar-clock').slice(-1)[0]).toHaveTextContent('10:00 AM • Tue 8 Dec');
  });

  it('saves the sleep window and daily maximum', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.mocked(calendarApi.saveSettings).mockResolvedValue({ id: 1, name: 'Nimal', email: 'n@x.co' });
    renderPage(<SettingsPage />);
    await user.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(calendarApi.saveSettings).toHaveBeenCalledWith({ timezone: 'UTC', sleep_start: '00:00', sleep_end: '04:00', daily_max_work_hours: 8 }));
  });
});
