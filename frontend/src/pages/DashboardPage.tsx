import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardHeader } from '../components/dashboard/DashboardHeader';
import { FocusList } from '../components/dashboard/FocusList';
import { MissedWork } from '../components/dashboard/MissedWork';
import { OverallProgressCard } from '../components/dashboard/OverallProgressCard';
import { TodaySummary } from '../components/dashboard/TodaySummary';
import { TodayTimeline } from '../components/dashboard/TodayTimeline';
import { UpcomingDeadlines } from '../components/dashboard/UpcomingDeadlines';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { useAuth } from '../hooks/useAuth';
import { useCurrentTime } from '../hooks/useCurrentTime';
import { useToast } from '../hooks/useToast';
import { SCHEDULE_CHANGED_EVENT } from '../services/calendarApi';
import { dashboardApi } from '../services/dashboardApi';
import { AUTO_MISSED_EVENT } from '../services/scheduleApi';
import { timetableApi } from '../services/timetableApi';
import type { ApiError } from '../types';
import type { Dashboard, FocusItem } from '../types/dashboard';
import type { ClockFormat } from '../utils/time';

const REFRESH_MS = 60_000;

const links = [
  { to: '/exams', label: 'View exams' },
  { to: '/projects', label: 'View projects' },
  { to: '/self-study', label: 'View self study' },
  { to: '/calendar', label: 'View calendar' },
];

/**
 * The Dashboard: a read-only summary of the signed-in user's real data. Nothing is created here (no add buttons):
 * exams, projects, self study, tasks and lectures are added from their own tabs. The only action is ticking a focus
 * item, which completes the real record so every other view and the overall progress follow.
 */
export default function DashboardPage() {
  const toast = useToast();
  const { user } = useAuth();
  const { parts, timezone } = useCurrentTime(user?.timezone);
  const format: ClockFormat = user?.clock_format ?? '24h';

  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    return dashboardApi
      .get()
      .then((d) => { setData(d); setError(null); })
      .catch((e: ApiError) => setError(e.message));
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, REFRESH_MS); // time passes: items become overdue, statuses change
    // work was changed in another view, or missed and moved automatically
    window.addEventListener(SCHEDULE_CHANGED_EVENT, load);
    window.addEventListener(AUTO_MISSED_EVENT, load);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(SCHEDULE_CHANGED_EVENT, load);
      window.removeEventListener(AUTO_MISSED_EVENT, load);
    };
  }, [load]);

  async function complete(item: FocusItem) {
    setBusyId(item.id);
    try {
      const r = await timetableApi.complete(item.id);
      toast.success(r.progress ? `${r.message} ${r.progress.name}: ${r.progress.actual_progress}% done.` : r.message);
      await load();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <DashboardHeader name={data?.user.name ?? user?.name} parts={parts} timezone={timezone} format={format} />

      {error && <ErrorMessage message={error} onRetry={load} />}
      {!data && !error && <Spinner label="Loading your dashboard…" />}

      {data && (
        <>
          <div className="grid gap-5 lg:grid-cols-3">
            <TodaySummary today={data.today} />
            <div className="lg:col-span-2 lg:row-span-2"><TodayTimeline entries={data.today_timetable} format={format} /></div>
            <FocusList items={data.focus_items} format={format} busyId={busyId} onComplete={complete} />
          </div>

          <OverallProgressCard progress={data.overall_progress} />

          <div className="grid gap-5 lg:grid-cols-2">
            <UpcomingDeadlines items={data.upcoming_deadlines} format={format} />
            <MissedWork items={data.missed_items} format={format} />
          </div>

          <nav aria-label="Open a section" className="flex flex-wrap gap-x-5 gap-y-2 rounded-2xl bg-white p-4 text-sm font-semibold shadow-sm ring-1 ring-slate-100">
            {links.map((l) => <Link key={l.to} to={l.to} className="text-blue-700 hover:underline">{l.label}</Link>)}
          </nav>
        </>
      )}
    </div>
  );
}
