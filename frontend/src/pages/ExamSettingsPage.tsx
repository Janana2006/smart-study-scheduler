import { useNavigate, useParams } from 'react-router-dom';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { ExamForm } from '../components/ExamForm';
import { ExamShell } from '../components/ExamShell';
import { useExam } from '../hooks/useExam';
import { useToast } from '../hooks/useToast';
import { examApi } from '../services';
import type { ApiError, ExamInput } from '../types';

export default function ExamSettingsPage() {
  const { examId } = useParams();
  const { exam, setExam, loading, error, reload } = useExam(examId);
  const navigate = useNavigate();
  const toast = useToast();

  if (loading) return <Spinner label="Loading settings…" />;
  if (error || !exam) return <ErrorMessage message={error ?? 'Exam not found.'} onRetry={reload} />;

  async function save(values: ExamInput) {
    setExam(await examApi.update(exam!.id, values));
    toast.success('Exam settings saved. Regenerate the study plan to apply new dates.');
  }

  async function remove() {
    if (!window.confirm(`Delete "${exam!.name}" and all its lessons and sessions? This cannot be undone.`)) return;
    try {
      await examApi.remove(exam!.id);
      toast.success('Exam deleted.');
      navigate('/exams', { replace: true });
    } catch (e) {
      toast.error((e as ApiError).message);
    }
  }

  return (
    <ExamShell exam={exam}>
      <div className="max-w-2xl space-y-6">
        <ExamForm
          submitLabel="Save settings"
          onSubmit={save}
          initial={{
            name: exam.name,
            subject: exam.subject,
            exam_date: exam.exam_date,
            exam_time: exam.exam_time,
            study_start_date: exam.study_start_date,
            final_revision_days: exam.final_revision_days,
            daily_max_study_hours: exam.daily_max_study_hours,
          }}
        />
        <section className="rounded-2xl border border-red-200 bg-white p-5">
          <h2 className="font-semibold text-red-700">Danger zone</h2>
          <p className="mt-1 text-sm text-slate-600">Deleting an exam removes its lessons, study sessions and history.</p>
          <button onClick={remove} className="mt-3 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
            Delete exam
          </button>
        </section>
      </div>
    </ExamShell>
  );
}
