import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ErrorMessage, Spinner, EmptyState } from '../components/Feedback';
import { ExamShell } from '../components/ExamShell';
import { ProgressCard } from '../components/ProgressCard';
import { SessionItem } from '../components/SessionItem';
import { useExam } from '../hooks/useExam';
import { useSessionActions } from '../hooks/useSessionActions';
import { useToast } from '../hooks/useToast';
import { examApi, studySessionApi } from '../services';
import type { ApiError, StudySession } from '../types';
import { formatMinutes } from '../utils/format';

export default function ExamOverviewPage() {
  const { examId } = useParams();
  const { exam, setExam, loading, error, reload } = useExam(examId);
  const actions = useSessionActions(setExam);
  const toast = useToast();
  const [today, setToday] = useState<StudySession[]>([]);
  const [generating, setGenerating] = useState(false);

  // Today's tasks come from GET /exams/{id}/today and refresh whenever the exam data changes.
  useEffect(() => {
    if (!examId || !exam) return;
    studySessionApi.today(examId).then((r) => setToday(r.sessions)).catch(() => setToday([]));
  }, [examId, exam]);

  async function generate() {
    if (!examId) return;
    setGenerating(true);
    try {
      const { plan, exam: fresh } = await examApi.generatePlan(examId);
      setExam(fresh);
      if (plan.overload_warning) toast.error(plan.overload_message ?? 'The plan is overloaded.');
      else toast.success(`Study plan ready: ${plan.sessions_created} sessions (${formatMinutes(plan.total_planned_minutes)}).`);
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setGenerating(false);
    }
  }

  if (loading) return <Spinner label="Loading exam…" />;
  if (error || !exam) return <ErrorMessage message={error ?? 'Exam not found.'} onRetry={reload} />;

  const hasPlan = (exam.study_sessions?.length ?? 0) > 0;
  const missed = (exam.study_sessions ?? []).filter((s) => s.status === 'Missed');
  const handlers = {
    onComplete: actions.complete,
    onUncomplete: actions.uncomplete,
    onMiss: actions.miss,
    onReschedule: actions.reschedule,
  };

  return (
    <ExamShell exam={exam}>
      <div className="space-y-6">
        <ProgressCard progress={exam.progress} />

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={generate}
            disabled={generating || exam.progress.total_lessons === 0}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {generating ? 'Generating…' : hasPlan ? 'Regenerate study plan' : 'Generate study plan'}
          </button>
          {exam.progress.total_lessons === 0 && (
            <span className="text-sm text-slate-500">
              <Link to={`/exams/${exam.id}/lessons`} className="text-blue-700 hover:underline">
                Add lessons
              </Link>{' '}
              first.
            </span>
          )}
        </div>

        <section>
          <h2 className="mb-2 text-lg font-semibold text-slate-900">Today’s tasks</h2>
          {today.length === 0 ? (
            <EmptyState title="Nothing scheduled for today" message={hasPlan ? 'Enjoy the breathing room.' : 'Generate a study plan to schedule sessions.'} />
          ) : (
            <ul className="space-y-2">
              {today.map((s) => (
                <SessionItem key={s.id} session={s} busy={actions.busyId === s.id} {...handlers} />
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold text-slate-900">Missed tasks</h2>
          {missed.length === 0 ? (
            <p className="text-sm text-slate-500">No missed tasks.</p>
          ) : (
            <ul className="space-y-2">
              {missed.map((s) => (
                <SessionItem key={s.id} session={s} busy={actions.busyId === s.id} {...handlers} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </ExamShell>
  );
}
