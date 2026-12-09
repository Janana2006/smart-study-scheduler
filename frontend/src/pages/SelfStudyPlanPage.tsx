import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Modal } from '../components/calendar/Modal';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { LessonForm } from '../components/selfstudy/LessonForm';
import { PlanForm } from '../components/selfstudy/PlanForm';
import { SelfStudyProgressCard } from '../components/selfstudy/SelfStudyProgressCard';
import { SelfStudySessions } from '../components/selfstudy/SelfStudySessions';
import { StudyChart } from '../components/selfstudy/StudyChart';
import { useAuth } from '../hooks/useAuth';
import { useCurrentTime } from '../hooks/useCurrentTime';
import { useToast } from '../hooks/useToast';
import { examApi } from '../services';
import { projectApi } from '../services/projectApi';
import { AUTO_MISSED_EVENT } from '../services/scheduleApi';
import { selfStudyPlanApi } from '../services/selfStudyPlanApi';
import type { ApiError, Exam } from '../types';
import type { Project } from '../types/project';
import type { SelfStudyTask } from '../types/selfStudy';
import type { PlanResult, SelfStudyLesson, SelfStudyPlan } from '../types/selfStudyPlan';
import type { SelfStudyDay } from '../types/selfStudyProgress';
import { formatDate, formatMinutes } from '../utils/format';
import type { ClockFormat } from '../utils/time';

const LESSON_STYLE: Record<string, string> = {
  'Not started': 'bg-slate-100 text-slate-700',
  'In progress': 'bg-blue-100 text-blue-800',
  Completed: 'bg-emerald-100 text-emerald-800',
};

/**
 * One study plan: its end date, hours per day, lessons and scheduled sessions.
 * Adding or changing a lesson re-plans the open sessions; the sessions are the same records the Timetable and Calendar show.
 */
export default function SelfStudyPlanPage() {
  const { planId } = useParams();
  const id = Number(planId);
  const toast = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { parts } = useCurrentTime(user?.timezone);
  const today = parts.date;
  const nowMinutes = parts.hour * 60 + parts.minute;
  const format: ClockFormat = user?.clock_format ?? '24h';

  const [plan, setPlan] = useState<SelfStudyPlan | null>(null);
  const [sessions, setSessions] = useState<SelfStudyTask[]>([]);
  const [history, setHistory] = useState<SelfStudyDay[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exams, setExams] = useState<Pick<Exam, 'id' | 'name'>[]>([]);
  const [projects, setProjects] = useState<Pick<Project, 'id' | 'name'>[]>([]);

  const [addingLesson, setAddingLesson] = useState(false);
  const [editingLesson, setEditingLesson] = useState<SelfStudyLesson | null>(null);
  const [deletingLesson, setDeletingLesson] = useState<SelfStudyLesson | null>(null);
  const [editingPlan, setEditingPlan] = useState(false);
  const [deletingPlan, setDeletingPlan] = useState(false);

  const load = useCallback(() => {
    return selfStudyPlanApi.get(id)
      .then((r) => { setPlan(r.plan); setSessions(r.sessions); setHistory(r.history ?? []); setError(null); })
      .catch((e: ApiError) => setError(e.message));
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    window.addEventListener(AUTO_MISSED_EVENT, load);
    return () => window.removeEventListener(AUTO_MISSED_EVENT, load);
  }, [load]);
  useEffect(() => {
    examApi.list().then(setExams).catch(() => undefined);
    projectApi.list().then(setProjects).catch(() => undefined);
  }, []);

  /** Toasts what happened; a plan that cannot fit before its end date gets its own warning. */
  function report(r: PlanResult) {
    toast.success(r.message);
    if (r.generation.overload_warning && r.generation.overload_message) toast.error(r.generation.overload_message);
  }

  async function regenerate() {
    setBusy(true);
    try {
      report(await selfStudyPlanApi.generate(id));
      await load();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeLesson(lesson: SelfStudyLesson) {
    setDeletingLesson(null);
    setBusy(true);
    try {
      report(await selfStudyPlanApi.deleteLesson(id, lesson.id));
      await load();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function removePlan() {
    setDeletingPlan(false);
    try {
      await selfStudyPlanApi.remove(id);
      toast.success('Study plan deleted.');
      navigate('/self-study');
    } catch (e) {
      toast.error((e as ApiError).message);
    }
  }

  if (error) return <div className="space-y-3"><Link to="/self-study" className="text-sm text-teal-700 hover:underline">← Self Study</Link><ErrorMessage message={error} onRetry={load} /></div>;
  if (!plan) return <Spinner label="Loading study plan…" />;

  return (
    <div className="space-y-4">
      <Link to="/self-study" className="text-sm text-teal-700 hover:underline">← Self Study</Link>

      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-600 via-cyan-600 to-sky-600 p-5 text-white shadow-lg shadow-teal-200">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-white/80">Study plan · {plan.category}</p>
            <h1 className="text-2xl font-extrabold tracking-tight">{plan.name}</h1>
            {plan.description && <p className="mt-0.5 text-sm text-white/90">{plan.description}</p>}
            <p className="mt-1 text-sm text-white/85">
              {formatDate(plan.start_date)} → {formatDate(plan.end_date)} · {plan.daily_hours} hours a day · {plan.priority} priority
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setAddingLesson(true)} className="rounded-full bg-white px-4 py-1.5 text-sm font-bold text-teal-700 shadow-md transition hover:scale-[1.03]">＋ Add lesson</button>
            <button onClick={regenerate} disabled={busy} className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium ring-1 ring-white/30 transition hover:bg-white/25 disabled:opacity-60">Regenerate plan</button>
            <button onClick={() => setEditingPlan(true)} className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium ring-1 ring-white/30 transition hover:bg-white/25">Edit plan</button>
            <button onClick={() => setDeletingPlan(true)} className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium ring-1 ring-white/30 transition hover:bg-white/25">Delete plan</button>
          </div>
        </div>
      </div>

      <div data-testid="plan-progress" className="space-y-3">
        <SelfStudyProgressCard
          title="Plan progress"
          actual={plan.actual_progress} expected={plan.expected_progress} difference={plan.progress_difference} status={plan.progress_status}
          hasWork={plan.lessons_total > 0} emptyText="Add lessons to start tracking your progress." statusTestId="plan-status"
          stats={[
            { label: 'Days left', value: String(plan.days_remaining) },
            { label: 'Lessons', value: `${plan.lessons_completed}/${plan.lessons_total}` },
            { label: 'Studied', value: formatMinutes(plan.completed_minutes) },
            { label: 'Remaining', value: formatMinutes(plan.remaining_minutes) },
          ]}
          warnings={plan.overload_warning && plan.overload_message ? [plan.overload_message] : []}
        />
        {history.length > 0 && <StudyChart title="Last 14 days" days={history} today={today} />}
      </div>

      <section aria-label="Lessons" data-testid="plan-lessons">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Lessons</h2>
          <button onClick={() => setAddingLesson(true)} className="rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100">Add lesson</button>
        </div>
        {plan.lessons.length === 0 ? (
          <div data-testid="lessons-empty" className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <p className="font-semibold text-slate-900">No lessons yet</p>
            <p className="mt-1 text-sm text-slate-500">Add what you want to learn, for example “Variables and types”, “Collections”, “Streams”. Each lesson gets a time estimate and the system schedules it before {formatDate(plan.end_date)}.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {plan.lessons.map((l) => (
              <li key={l.id} data-testid={`lesson-${l.id}`} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-semibold text-slate-900">{l.title}</h3>
                      <span data-testid="lesson-status" className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${LESSON_STYLE[l.status]}`}>{l.status}</span>
                      <span className="text-[11px] text-slate-500">{l.priority} priority</span>
                    </div>
                    {l.description && <p className="text-xs text-slate-500">{l.description}</p>}
                    <p className="mt-0.5 text-xs text-slate-500">{formatMinutes(l.completed_minutes)} of {formatMinutes(l.estimated_minutes)} · {l.sessions_completed}/{l.sessions_total} sessions done</p>
                  </div>
                  <div className="flex gap-1.5">
                    <button onClick={() => setEditingLesson(l)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50">Edit</button>
                    <button onClick={() => setDeletingLesson(l)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-50">Delete</button>
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-500" style={{ width: `${l.progress_percent}%` }} /></div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Scheduled sessions" className="space-y-2">
        <h2 className="text-lg font-bold text-slate-900">Scheduled sessions</h2>
        {sessions.length === 0 ? (
          <p data-testid="sessions-empty" className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
            {plan.lessons.length === 0 ? 'Sessions appear here once you add lessons.' : 'No sessions are scheduled.'}
          </p>
        ) : (
          <SelfStudySessions tasks={sessions} onChanged={load} today={today} nowMinutes={nowMinutes} format={format} exams={exams} projects={projects} />
        )}
      </section>

      {addingLesson && <LessonForm planId={id} onClose={() => setAddingLesson(false)} onSaved={(r) => { setAddingLesson(false); report(r); load(); }} />}
      {editingLesson && <LessonForm planId={id} lesson={editingLesson} onClose={() => setEditingLesson(null)} onSaved={(r) => { setEditingLesson(null); report(r); load(); }} />}
      {editingPlan && <PlanForm plan={plan} today={today} onClose={() => setEditingPlan(false)} onSaved={(_p, m) => { setEditingPlan(false); toast.success(m); load(); }} />}
      {deletingLesson && (
        <Modal title="Delete lesson" onClose={() => setDeletingLesson(null)}>
          <div className="space-y-3 text-sm">
            <p className="text-slate-700">Delete “{deletingLesson.title}”? Its scheduled sessions are removed from the Timetable and the Calendar. Sessions you already completed stay in your history.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeletingLesson(null)} className="rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button onClick={() => removeLesson(deletingLesson)} className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700">Delete lesson</button>
            </div>
          </div>
        </Modal>
      )}
      {deletingPlan && (
        <Modal title="Delete study plan" onClose={() => setDeletingPlan(false)}>
          <div className="space-y-3 text-sm">
            <p className="text-slate-700">Delete “{plan.name}” and all its lessons? Its scheduled sessions are removed from the Timetable and the Calendar. Sessions you already completed stay in your history.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeletingPlan(false)} className="rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button onClick={removePlan} className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700">Delete plan</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
