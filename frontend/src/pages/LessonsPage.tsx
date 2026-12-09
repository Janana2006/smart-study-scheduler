import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { ExamShell } from '../components/ExamShell';
import { inputClass } from '../components/Field';
import { LessonForm } from '../components/LessonForm';
import { ProgressBar } from '../components/ProgressBar';
import { useExam } from '../hooks/useExam';
import { useToast } from '../hooks/useToast';
import { lessonApi } from '../services';
import type { ApiError, Lesson, LessonInput } from '../types';
import { formatMinutes } from '../utils/format';

export default function LessonsPage() {
  const { examId } = useParams();
  const { exam, setExam, loading, error, reload } = useExam(examId);
  const toast = useToast();
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [filters, setFilters] = useState({ status: '', priority: '', difficulty: '' });

  const lessons = exam?.lessons ?? [];
  const visible = useMemo(
    () =>
      lessons.filter(
        (l) =>
          (!filters.status || l.status === filters.status) &&
          (!filters.priority || l.priority === filters.priority) &&
          (!filters.difficulty || l.difficulty === filters.difficulty),
      ),
    [lessons, filters],
  );

  if (loading) return <Spinner label="Loading lessons…" />;
  if (error || !exam) return <ErrorMessage message={error ?? 'Exam not found.'} onRetry={reload} />;

  async function guard(fn: () => Promise<void>, success: string) {
    try {
      await fn();
      toast.success(success);
    } catch (e) {
      toast.error((e as ApiError).message);
    }
  }

  async function add(values: LessonInput) {
    await lessonApi.create(exam!.id, values); // validation errors surface in the form
    await reload();
    toast.success('Lesson added.');
    setShowAdd(false);
  }

  async function edit(lesson: Lesson, values: LessonInput) {
    await lessonApi.update(lesson.id, values);
    await reload();
    toast.success('Lesson updated.');
    setEditingId(null);
  }

  const remove = (lesson: Lesson) => {
    if (!window.confirm(`Delete "${lesson.title}"? Its planned sessions will be removed too.`)) return;
    void guard(async () => {
      await lessonApi.remove(lesson.id);
      await reload();
    }, 'Lesson deleted.');
  };

  const complete = (lesson: Lesson) =>
    guard(async () => {
      const result = await lessonApi.complete(lesson.id);
      setExam(result.exam);
    }, 'Lesson marked complete.');

  const done = lessons.filter((l) => l.status === 'Completed').length;

  return (
    <ExamShell exam={exam}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          {done} of {lessons.length} lessons completed
        </p>
        <button onClick={() => setShowAdd((s) => !s)} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          {showAdd ? 'Close form' : 'Add lesson'}
        </button>
      </div>

      {showAdd && (
        <div className="mb-5">
          <LessonForm submitLabel="Add lesson" onSubmit={add} onCancel={() => setShowAdd(false)} />
        </div>
      )}

      {lessons.length > 0 && (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <select aria-label="Filter by status" className={inputClass} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">All statuses</option>
            <option>Not started</option>
            <option>In progress</option>
            <option>Completed</option>
          </select>
          <select aria-label="Filter by priority" className={inputClass} value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })}>
            <option value="">All priorities</option>
            <option>High</option>
            <option>Medium</option>
            <option>Low</option>
          </select>
          <select aria-label="Filter by difficulty" className={inputClass} value={filters.difficulty} onChange={(e) => setFilters({ ...filters, difficulty: e.target.value })}>
            <option value="">All difficulties</option>
            <option>Difficult</option>
            <option>Medium</option>
            <option>Easy</option>
          </select>
        </div>
      )}

      {lessons.length === 0 ? (
        <EmptyState title="No lessons yet" message="Add the lessons or model papers you need to cover for this exam." />
      ) : visible.length === 0 ? (
        <p className="text-sm text-slate-500">No lessons match these filters.</p>
      ) : (
        <ul className="space-y-3">
          {visible.map((lesson) =>
            editingId === lesson.id ? (
              <li key={lesson.id}>
                <LessonForm
                  initial={{ title: lesson.title, description: lesson.description, estimated_minutes: lesson.estimated_minutes, difficulty: lesson.difficulty, priority: lesson.priority }}
                  submitLabel="Save changes"
                  onSubmit={(v) => edit(lesson, v)}
                  onCancel={() => setEditingId(null)}
                />
              </li>
            ) : (
              <li key={lesson.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-slate-900">{lesson.title}</h3>
                    {lesson.description && <p className="text-sm text-slate-500">{lesson.description}</p>}
                    <p className="mt-1 text-xs text-slate-500">
                      {lesson.priority} priority · {lesson.difficulty} · {lesson.status} · {formatMinutes(lesson.completed_minutes)} / {formatMinutes(lesson.estimated_minutes)}
                    </p>
                  </div>
                  <div className="flex gap-3 text-sm">
                    {lesson.status !== 'Completed' && (
                      <button onClick={() => complete(lesson)} className="font-medium text-emerald-700 hover:underline">
                        Mark complete
                      </button>
                    )}
                    <button onClick={() => setEditingId(lesson.id)} className="font-medium text-blue-700 hover:underline">
                      Edit
                    </button>
                    <button onClick={() => remove(lesson)} className="font-medium text-red-700 hover:underline">
                      Delete
                    </button>
                  </div>
                </div>
                <div className="mt-3">
                  <ProgressBar value={lesson.progress_percent} label={`${lesson.title} completion`} />
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </ExamShell>
  );
}
