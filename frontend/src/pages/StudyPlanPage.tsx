import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { ExamShell } from '../components/ExamShell';
import { ProgressCard } from '../components/ProgressCard';
import { SessionItem } from '../components/SessionItem';
import { useExam } from '../hooks/useExam';
import { useSessionActions } from '../hooks/useSessionActions';
import { useToast } from '../hooks/useToast';
import { examApi } from '../services';
import type { ApiError, StudySession } from '../types';
import { formatLongDate, formatMinutes } from '../utils/format';

const TABS = ['All', 'Pending', 'Completed', 'Missed', 'Final revision'] as const;
type Tab = (typeof TABS)[number];

function matches(tab: Tab, s: StudySession): boolean {
  switch (tab) {
    case 'Pending':
      return s.status === 'Pending' || s.status === 'In Progress';
    case 'Completed':
      return s.status === 'Completed';
    case 'Missed':
      return s.status === 'Missed';
    case 'Final revision':
      return s.type === 'Final Revision';
    default:
      return true;
  }
}

export default function StudyPlanPage() {
  const { examId } = useParams();
  const { exam, setExam, loading, error, reload } = useExam(examId);
  const actions = useSessionActions(setExam);
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('All');
  const [generating, setGenerating] = useState(false);

  const sessions = exam?.study_sessions ?? [];
  const grouped = useMemo(() => {
    const map = new Map<string, StudySession[]>();
    sessions.filter((s) => matches(tab, s)).forEach((s) => map.set(s.scheduled_date, [...(map.get(s.scheduled_date) ?? []), s]));
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [sessions, tab]);

  if (loading) return <Spinner label="Loading study plan…" />;
  if (error || !exam) return <ErrorMessage message={error ?? 'Exam not found.'} onRetry={reload} />;

  async function generate() {
    setGenerating(true);
    try {
      const { plan, exam: fresh } = await examApi.generatePlan(exam!.id);
      setExam(fresh);
      if (plan.overload_warning) toast.error(plan.overload_message ?? 'The plan is overloaded.');
      else toast.success(`Study plan updated: ${plan.sessions_created} sessions (${formatMinutes(plan.total_planned_minutes)}).`);
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setGenerating(false);
    }
  }

  const handlers = {
    onComplete: actions.complete,
    onUncomplete: actions.uncomplete,
    onMiss: actions.miss,
    onReschedule: actions.reschedule,
  };

  return (
    <ExamShell exam={exam}>
      <div className="space-y-5">
        <ProgressCard progress={exam.progress} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label="Filter sessions" className="flex flex-wrap gap-1">
            {TABS.map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`rounded-full px-3 py-1.5 text-sm font-medium ${tab === t ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            onClick={generate}
            disabled={generating || exam.progress.total_lessons === 0}
            className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {generating ? 'Generating…' : sessions.length ? 'Regenerate plan' : 'Generate plan'}
          </button>
        </div>

        {sessions.length === 0 ? (
          <EmptyState
            title="No study plan yet"
            message={exam.progress.total_lessons === 0 ? 'Add lessons first, then generate your plan.' : 'Generate a plan to schedule your study sessions.'}
          />
        ) : grouped.length === 0 ? (
          <p className="text-sm text-slate-500">No sessions in “{tab}”.</p>
        ) : (
          grouped.map(([date, items]) => (
            <section key={date} aria-label={formatLongDate(date)}>
              <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{formatLongDate(date)}</h2>
              <ul className="space-y-2">
                {items.map((s) => (
                  <SessionItem key={s.id} session={s} busy={actions.busyId === s.id} {...handlers} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </ExamShell>
  );
}
