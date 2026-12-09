import { useState, type FormEvent } from 'react';
import type { ApiError, Priority } from '../types';
import type { ProjectInput, ProjectStatus } from '../types/project';
import { todayString } from '../utils/format';
import { Field, inputClass } from './Field';

interface Props {
  initial?: ProjectInput;
  submitLabel: string;
  showStatus?: boolean;
  onSubmit: (values: ProjectInput) => Promise<void>;
}

const TYPES = ['Dissertation', 'Thesis', 'Research paper', 'Assignment', 'Capstone', 'Other'];

type FormState = Record<'name' | 'description' | 'project_type' | 'start_date' | 'deadline' | 'daily_target_hours' | 'final_review_days', string>;

export function ProjectForm({ initial, submitLabel, showStatus, onSubmit }: Props) {
  const isEdit = !!initial;
  const [values, setValues] = useState<FormState>({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    project_type: initial?.project_type ?? 'Dissertation',
    start_date: initial?.start_date ?? todayString(),
    deadline: initial?.deadline ?? '',
    daily_target_hours: String(initial?.daily_target_hours ?? ''),
    final_review_days: String(initial?.final_review_days ?? 2),
  });
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? 'Medium');
  const [status, setStatus] = useState<ProjectStatus>(initial?.status ?? 'Active');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof FormState) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!values.name.trim()) e.name = 'Project name is required';
    if (!values.project_type.trim()) e.project_type = 'Project type is required';
    if (!values.start_date) e.start_date = 'Start date is required';
    if (!values.deadline) e.deadline = 'Deadline is required';
    else if (!isEdit && values.deadline <= todayString()) e.deadline = 'Deadline must be in the future';
    else if (values.start_date && values.start_date >= values.deadline) e.start_date = 'Start date must be before the deadline';
    const days = Number(values.final_review_days);
    if (!Number.isInteger(days) || days < 1 || days > 3) e.final_review_days = 'Final review days must be between 1 and 3';
    const hours = Number(values.daily_target_hours);
    if (!values.daily_target_hours || !(hours > 0)) e.daily_target_hours = 'Daily target hours must be greater than 0';
    else if (hours > 12) e.daily_target_hours = 'Daily target hours cannot exceed 12';
    return e;
  }

  async function handleSubmit(ev: FormEvent) {
    ev.preventDefault();
    const found = validate();
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length) return;

    setSubmitting(true);
    try {
      await onSubmit({
        name: values.name.trim(),
        description: values.description.trim() || null,
        project_type: values.project_type,
        start_date: values.start_date,
        deadline: values.deadline,
        daily_target_hours: Number(values.daily_target_hours),
        final_review_days: Number(values.final_review_days),
        priority,
        ...(showStatus ? { status } : {}),
      });
    } catch (e) {
      const err = e as ApiError;
      const mapped: Record<string, string> = {};
      Object.entries(err.errors ?? {}).forEach(([k, v]) => (mapped[k] = v[0]));
      setErrors(mapped);
      if (!Object.keys(mapped).length) setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
      {formError && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {formError}
        </p>
      )}
      <Field label="Project name" error={errors.name}>
        <input className={inputClass} value={values.name} onChange={set('name')} />
      </Field>
      <Field label="Description (optional)" error={errors.description}>
        <textarea className={inputClass} rows={3} value={values.description} onChange={set('description')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Project type" error={errors.project_type}>
          <select className={inputClass} value={values.project_type} onChange={set('project_type')}>
            {[...new Set([...(initial ? [initial.project_type] : []), ...TYPES])].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Priority" error={errors.priority}>
          <select className={inputClass} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
          </select>
        </Field>
        <Field label="Start date" error={errors.start_date}>
          <input type="date" className={inputClass} value={values.start_date} onChange={set('start_date')} />
        </Field>
        <Field label="Deadline" error={errors.deadline}>
          <input type="date" className={inputClass} value={values.deadline} onChange={set('deadline')} />
        </Field>
        <Field label="Daily target hours" error={errors.daily_target_hours}>
          <input type="number" step="0.25" className={inputClass} value={values.daily_target_hours} onChange={set('daily_target_hours')} />
        </Field>
        <Field label="Final review days (1-3)" error={errors.final_review_days}>
          <input type="number" className={inputClass} value={values.final_review_days} onChange={set('final_review_days')} />
        </Field>
        {showStatus && (
          <Field label="Status" error={errors.status}>
            <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as ProjectStatus)}>
              <option>Active</option>
              <option>On hold</option>
              <option>Completed</option>
            </select>
          </Field>
        )}
      </div>
      <button disabled={submitting} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
        {submitting ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
