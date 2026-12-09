import { useState, type FormEvent } from 'react';
import type { ApiError, Difficulty, LessonInput, Priority } from '../types';
import { Field, inputClass } from './Field';

interface Props {
  initial?: LessonInput;
  submitLabel: string;
  onSubmit: (values: LessonInput) => Promise<void>;
  onCancel?: () => void;
}

export function LessonForm({ initial, submitLabel, onSubmit, onCancel }: Props) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [minutes, setMinutes] = useState(String(initial?.estimated_minutes ?? ''));
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty ?? 'Medium');
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? 'Medium');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(ev: FormEvent) {
    ev.preventDefault();
    const found: Record<string, string> = {};
    if (!title.trim()) found.title = 'Title is required';
    const m = Number(minutes);
    if (!minutes || !Number.isInteger(m) || m < 15) found.estimated_minutes = 'Estimated minutes must be at least 15';
    setErrors(found);
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      await onSubmit({ title: title.trim(), description: description.trim() || null, estimated_minutes: m, difficulty, priority });
      if (!initial) {
        setTitle('');
        setDescription('');
        setMinutes('');
      }
    } catch (e) {
      const err = e as ApiError;
      const mapped: Record<string, string> = {};
      Object.entries(err.errors ?? {}).forEach(([k, v]) => (mapped[k] = v[0]));
      setErrors(Object.keys(mapped).length ? mapped : { title: err.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
      <Field label="Lesson title" error={errors.title}>
        <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Description (optional)" error={errors.description}>
        <textarea className={inputClass} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Estimated minutes" error={errors.estimated_minutes}>
          <input type="number" className={inputClass} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
        <Field label="Difficulty" error={errors.difficulty}>
          <select className={inputClass} value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            <option>Easy</option>
            <option>Medium</option>
            <option>Difficult</option>
          </select>
        </Field>
        <Field label="Priority" error={errors.priority}>
          <select className={inputClass} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
          </select>
        </Field>
      </div>
      <div className="flex gap-2">
        <button disabled={submitting} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
          {submitting ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
