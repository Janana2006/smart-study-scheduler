import { useCallback, useEffect, useState } from 'react';
import { useCurrentTime } from '../../hooks/useCurrentTime';
import { calendarApi, SCHEDULE_CHANGED_EVENT } from '../../services/calendarApi';
import type { DashboardNow } from '../../types/calendar';
import { deriveNowState, type ClockFormat } from '../../utils/time';
import { CurrentStatusBadge } from './CurrentStatusBadge';
import { DayTimelineBar } from './DayTimelineBar';
import { LiveClock } from './LiveClock';
import { NextEventCountdown } from './NextEventCountdown';
import { TodayWorkloadMini } from './TodayWorkloadMini';

const REFRESH_MS = 60_000;

/**
 * Top of the dashboard: live clock, date, timezone, what is happening now, the countdown to the next event,
 * today's workload and a day timeline. The clock keeps working even if the schedule cannot be loaded.
 */
export function DashboardLiveTimeHeader() {
  const [data, setData] = useState<DashboardNow | null>(null);
  const [failed, setFailed] = useState(false);

  const { parts, timezone: zone } = useCurrentTime(data?.timezone);
  const format: ClockFormat = data?.clock_format ?? '24h';
  const sleep = data?.sleep ?? { start: '00:00', end: '04:00' };

  const load = useCallback(() => {
    calendarApi.now().then((d) => { setData(d); setFailed(false); }).catch(() => setFailed(true));
  }, []);

  useEffect(load, [load]);
  useEffect(() => {
    const id = window.setInterval(load, REFRESH_MS); // safety refresh
    window.addEventListener(SCHEDULE_CHANGED_EVENT, load); // event created, moved, completed or deleted
    return () => {
      window.clearInterval(id);
      window.removeEventListener(SCHEDULE_CHANGED_EVENT, load);
    };
  }, [load]);

  // a new day started: today's items are stale
  const loadedDay = data?.today_workload.date;
  useEffect(() => {
    if (loadedDay && loadedDay !== parts.date) load();
  }, [parts.date, loadedDay, load]);

  const state = data ? deriveNowState(data.today_items, parts, sleep) : null;

  return (
    <section aria-label="Live time" data-testid="live-time-header" className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <LiveClock parts={parts} format={format} timezone={zone} />
        <div className="min-w-0 flex-1 space-y-2 sm:max-w-xl">
          {state && data ? (
            <>
              <CurrentStatusBadge state={state} />
              <NextEventCountdown state={state} format={format} />
              <TodayWorkloadMini workload={data.today_workload} completedMinutes={completedMinutes(data)} />
              <DayTimelineBar items={data.today_items} sleep={sleep} nowMinutes={parts.hour * 60 + parts.minute} date={parts.date} />
            </>
          ) : failed ? (
            <p data-testid="schedule-unavailable" className="text-sm text-slate-500">Schedule unavailable right now.</p>
          ) : (
            <p className="text-sm text-slate-400">Loading your schedule…</p>
          )}
        </div>
      </div>
    </section>
  );
}

function completedMinutes(data: DashboardNow): number {
  return data.today_items
    .filter((i) => i.is_work && i.status === 'Completed')
    .reduce((sum, i) => sum + (Date.parse(`${i.end_at.replace(' ', 'T')}:00Z`) - Date.parse(`${i.start_at.replace(' ', 'T')}:00Z`)) / 60000, 0);
}
