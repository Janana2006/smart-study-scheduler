import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExamCard } from '../components/ExamCard';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { examApi } from '../services';
import type { ApiError, Exam } from '../types';

/** The Exams tab: every exam with its own progress. Exams are created here. */
export default function ExamsPage() {
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    examApi
      .list()
      .then(setExams)
      .catch((e: ApiError) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  if (error) return <ErrorMessage message={error} onRetry={load} />;
  if (!exams) return <Spinner label="Loading your exams…" />;

  if (exams.length === 0) {
    return (
      <EmptyState
        title="No exams yet"
        message="Create an exam to get an automatic study plan and track your progress."
        actionLabel="Create your first exam"
        actionTo="/exams/new"
      />
    );
  }

  return (
    <div>
      <div className="mb-5 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Your exams</h1>
        <Link to="/exams/new" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          New exam
        </Link>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {exams.map((exam) => (
          <ExamCard key={exam.id} exam={exam} />
        ))}
      </div>
    </div>
  );
}
