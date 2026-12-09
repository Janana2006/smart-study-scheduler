import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { CategoryBreakdown } from '../components/selfstudy/CategoryBreakdown';
import { PlanCard } from '../components/selfstudy/PlanCard';
import { PlanForm } from '../components/selfstudy/PlanForm';
import { WeekCard } from '../components/selfstudy/ProgressHighlights';
import { RecentActivity } from '../components/selfstudy/RecentActivity';
import { SelfStudyForm } from '../components/selfstudy/SelfStudyForm';
import { SelfStudyProgressCard } from '../components/selfstudy/SelfStudyProgressCard';
import { SelfStudySessions } from '../components/selfstudy/SelfStudySessions';
import { StudyChart } from '../components/selfstudy/StudyChart';
import { useAuth } from '../hooks/useAuth';
import { useCurrentTime } from '../hooks/useCurrentTime';
import { useToast } from '../hooks/useToast';
import { examApi } from '../services';
import { projectApi } from '../services/projectApi';
import { AUTO_MISSED_EVENT } from '../services/scheduleApi';
import { selfStudyApi } from '../services/selfStudyApi';
import { selfStudyPlanApi } from '../services/selfStudyPlanApi';
import type { ApiError, Exam } from '../types';
import type { Project } from '../types/project';
import type { SelfStudyFilter, SelfStudyQuery, SelfStudySort, SelfStudySummary, SelfStudyTask } from '../types/selfStudy';
import type { SelfStudyPlan } from '../types/selfStudyPlan';
import type { SelfStudyActivityItem, SelfStudyProgress } from '../types/selfStudyProgress';
import { formatMinutes } from '../utils/format';
import type { ClockFormat } from '../utils/time';

const FILTERS: { key: SelfStudyFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'completed', label: 'Completed' },
  { key: 'missed', label: 'Missed' },
  { key: 'high', label: 'High priority' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
];

const SORTS: { key: SelfStudySort; label: string }[] = [
  { key: 'date', label: 'Date' },
  { key: 'priority', label: 'Priority' },
  { key: 'status', label: 'Status' },
  { key: 'duration', label: 'Duration' },
  { key: 'recent', label: 'Recently added' },
];

function queryFor(filter: SelfStudyFilter, sort: SelfStudySort): SelfStudyQuery {
  const q: SelfStudyQuery = { sort };
  if (filter === 'pending') q.status = 'Pending';
  if (filter === 'in_progress') q.status = 'In Progress';
  if (filter === 'completed') q.status = 'Completed';
  if (filter === 'missed') q.status = 'Missed';
  if (filter === 'high') q.priority = 'High';
  if (filter === 'week' || filter === 'month') q.period = filter;
  return q;
}

/**
 * Self Study: plan and track independent learning.
 *
 * "Add self-study task" creates a study plan (a goal such as "Master Java" with an end date and hours per day); the
 * lessons are added inside it and the system schedules them. A single session can still be added on its own.
 * Every session is one real calendar_events record, shown here, in the Timetable and in the Calendar.
 */
export default function SelfStudyPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { parts } = useCurrentTime(user?.timezone);
  const today = parts.date;
  const nowMinutes = parts.hour * 60 + parts.minute;
  const format: ClockFormat = user?.clock_format ?? '24h';

  const [filter, setFilter] = useState<SelfStudyFilter>('all');
  const [sort, setSort] = useState<SelfStudySort>('date');
  const [tasks, setTasks] = useState<SelfStudyTask[] | null>(null);
  const [plans, setPlans] = useState<SelfStudyPlan[] | null>(null);
  const [summary, setSummary] = useState<SelfStudySummary | null>(null);
  const [progress, setProgress] = useState<SelfStudyProgress | null>(null);
  const [activity, setActivity] = useState<SelfStudyActivityItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [exams, setExams] = useState<Pick<Exam, 'id' | 'name'>[]>([]);
  const [projects, setProjects] = useState<Pick<Project, 'id' | 'name'>[]>([]);

  const [addingPlan, setAddingPlan] = useState(false);
  const [addingSession, setAddingSession] = useState(false);

  /** Progress and the activity log are extras: if they fail the rest of the page still works. */
  const loadProgress = useCallback(() => {
    try {
      return Promise.all([selfStudyApi.progress(), selfStudyApi.activity(8)])
        .then(([p, a]) => { setProgress(p); setActivity(a); })
        .catch(() => undefined);
    } catch {
      return Promise.resolve();
    }
  }, []);

  const load = useCallback(() => {
    return Promise.all([selfStudyApi.list(queryFor(filter, sort)), selfStudyPlanApi.list(), loadProgress()])
      .then(([r, p]) => { setTasks(r.tasks); setSummary(r.summary); setPlans(p); setError(null); })
      .catch((e: ApiError) => setError(e.message));
  }, [filter, sort, loadProgress]);

  useEffect(() => { load(); }, [load]);

  // the server missed and moved work in the background: show the new state
  useEffect(() => {
    window.addEventListener(AUTO_MISSED_EVENT, load);
    return () => window.removeEventListener(AUTO_MISSED_EVENT, load);
  }, [load]);

  useEffect(() => {
    examApi.list().then(setExams).catch(() => undefined);
    projectApi.list().then(setProjects).catch(() => undefined);
  }, []);

  const cards = useMemo(() => summary && [
    { label: 'Total self-study tasks', value: String(summary.total_tasks), testId: 'card-total' },
    { label: 'Pending tasks', value: String(summary.pending_tasks), testId: 'card-pending' },
    { label: 'Completed tasks', value: String(summary.completed_tasks), testId: 'card-completed' },
    { label: 'Total planned hours', value: formatMinutes(summary.planned_minutes), testId: 'card-planned' },
    { label: 'Total completed hours', value: formatMinutes(summary.completed_minutes), testId: 'card-done' },
    { label: 'Current progress', value: `${summary.progress_percent}%`, testId: 'card-progress' },
  ], [summary]);

  const loaded = tasks !== null && plans !== null;
  const neverAdded = loaded && tasks.length === 0 && plans.length === 0 && summary?.total_tasks === 0;

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-600 via-cyan-600 to-sky-600 p-5 text-white shadow-lg shadow-teal-200">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Self Study</h1>
            <p className="text-sm text-white/85">Plan and track independent learning.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setAddingPlan(true)} className="rounded-full bg-white px-4 py-1.5 text-sm font-bold text-teal-700 shadow-md transition hover:scale-[1.03]">＋ Add self-study task</button>
            <button onClick={() => setAddingSession(true)} className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium ring-1 ring-white/30 transition hover:bg-white/25">Add single session</button>
            <Link to="/timetable" className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium ring-1 ring-white/30 transition hover:bg-white/25">View timetable</Link>
            <Link to="/calendar" className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium ring-1 ring-white/30 transition hover:bg-white/25">View calendar</Link>
          </div>
        </div>
      </div>

      {cards && (
        <div data-testid="self-study-summary" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {cards.map((c) => (
            <div key={c.label} data-testid={c.testId} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <p className="text-xs font-medium text-slate-500">{c.label}</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{c.value}</p>
            </div>
          ))}
        </div>
      )}

      {error && <ErrorMessage message={error} onRetry={load} />}
      {!loaded && !error && <Spinner label="Loading self-study tasks…" />}

      {neverAdded && (
        <div data-testid="self-study-empty" className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h2 className="text-lg font-semibold text-slate-900">No self-study tasks yet</h2>
          <p className="mx-auto mt-1 max-w-xl text-sm text-slate-500">
            Create a study plan such as “Master Java”: choose an end date and how many hours a day, then add the lessons. The system schedules them in your Timetable and Calendar.
          </p>
          <button onClick={() => setAddingPlan(true)} className="mt-5 rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700">Add self-study task</button>
        </div>
      )}

      {progress && (progress.sessions_total > 0 || progress.plans_total > 0) && (
        <section aria-label="Progress overview" data-testid="self-study-progress" className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Progress</h2>
          <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
            <SelfStudyProgressCard
              title="Self study progress"
              actual={progress.actual_progress} expected={progress.expected_progress} difference={progress.progress_difference} status={progress.progress_status}
              hasWork={progress.total_minutes > 0} emptyText="Add a study plan or a session to start tracking your progress."
              stats={[
                { label: 'Plans done', value: `${progress.plans_completed}/${progress.plans_total}` },
                { label: 'Lessons', value: `${progress.lessons_completed}/${progress.lessons_total}` },
                { label: 'Studied', value: formatMinutes(progress.completed_minutes) },
                { label: 'Remaining', value: formatMinutes(progress.remaining_minutes) },
              ]}
              warnings={progress.overload_warnings.map((w) => `${w.name}: ${w.message}`)}
            />
            <WeekCard progress={progress} />
          </div>
          <StudyChart title="Last 7 days" days={progress.last_7_days} today={today} />
          <div className="grid gap-3 lg:grid-cols-2">
            <CategoryBreakdown categories={progress.by_category} />
            <RecentActivity items={activity} format={format} />
          </div>
        </section>
      )}

      {plans && plans.length > 0 && (
        <section aria-label="Study plans" data-testid="study-plans">
          <h2 className="mb-2 text-lg font-bold text-slate-900">Study plans</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {plans.map((p) => <PlanCard key={p.id} plan={p} format={format} />)}
          </div>
        </section>
      )}

      {loaded && !neverAdded && (
        <section aria-label="Sessions" className="space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Sessions</h2>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="Filter tasks" className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button key={f.key} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}
                  className={`rounded-full border px-3 py-1 text-sm font-medium transition ${filter === f.key ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
                  {f.label}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 text-sm text-slate-600">
              Sort by
              <select aria-label="Sort tasks" value={sort} onChange={(e) => setSort(e.target.value as SelfStudySort)} className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm shadow-sm">
                {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </label>
          </div>

          {tasks && tasks.length === 0 && (
            <p data-testid="self-study-no-match" className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">No tasks match this filter.</p>
          )}
          {tasks && tasks.length > 0 && (
            <SelfStudySessions tasks={tasks} onChanged={load} today={today} nowMinutes={nowMinutes} format={format} exams={exams} projects={projects} />
          )}
        </section>
      )}

      {addingPlan && (
        <PlanForm today={today} onClose={() => setAddingPlan(false)}
          onSaved={(plan, message) => { setAddingPlan(false); toast.success(message); navigate(`/self-study/plans/${plan.id}`); }} />
      )}
      {addingSession && (
        <SelfStudyForm date={today} today={today} nowMinutes={nowMinutes} format={format} exams={exams} projects={projects} onClose={() => setAddingSession(false)}
          onSaved={(m) => { setAddingSession(false); toast.success(m); load(); }} />
      )}
    </div>
  );
}
