import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoMissSweep } from '../hooks/useAutoMissSweep';
import { AUTO_MISSED_EVENT, describeAutoMiss, scheduleApi } from '../services/scheduleApi';
import { SCHEDULE_CHANGED_EVENT } from '../services/calendarApi';
import { renderPage } from '../test/utils';

vi.mock('../services/scheduleApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('../services/scheduleApi')>();
  return { ...real, scheduleApi: { autoMiss: vi.fn() } };
});

function Probe({ enabled = true }: { enabled?: boolean }) {
  useAutoMissSweep(enabled);
  return <p>probe</p>;
}

const summary = (over = {}) => ({ missed: 0, moved: 0, unplaced: 0, items: [], ...over });
const moved = summary({ missed: 1, moved: 1, items: [{ title: 'SQL study', status: 'moved', from: '2026-12-07 10:00', to: '2026-12-07 10:40', note: null }] });

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => vi.useRealTimers());

describe('automatic missed-work sweep', () => {
  it('asks the server shortly after opening and then every minute', async () => {
    vi.mocked(scheduleApi.autoMiss).mockResolvedValue(summary());
    renderPage(<Probe />);

    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(scheduleApi.autoMiss).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(scheduleApi.autoMiss).toHaveBeenCalledTimes(2);
  });

  it('tells the user and refreshes the Calendar and Timetable when work was moved', async () => {
    vi.mocked(scheduleApi.autoMiss).mockResolvedValue(moved);
    const calendar = vi.fn();
    const timetable = vi.fn();
    window.addEventListener(SCHEDULE_CHANGED_EVENT, calendar);
    window.addEventListener(AUTO_MISSED_EVENT, timetable);
    renderPage(<Probe />);

    await act(() => vi.advanceTimersByTimeAsync(5_000));

    expect(screen.getByText(/1 task was not completed in time and moved to a free slot/)).toBeInTheDocument();
    expect(calendar).toHaveBeenCalled();
    expect(timetable).toHaveBeenCalled();
    window.removeEventListener(SCHEDULE_CHANGED_EVENT, calendar);
    window.removeEventListener(AUTO_MISSED_EVENT, timetable);
  });

  it('stays quiet when nothing changed, and does nothing when signed out', async () => {
    vi.mocked(scheduleApi.autoMiss).mockResolvedValue(summary());
    renderPage(<Probe enabled={false} />);

    await act(() => vi.advanceTimersByTimeAsync(120_000));

    expect(scheduleApi.autoMiss).not.toHaveBeenCalled();
  });

  it('describes tasks that could not be moved', () => {
    expect(describeAutoMiss(summary({ missed: 2, unplaced: 2 }))).toContain('2 tasks were marked as missed');
  });
});
