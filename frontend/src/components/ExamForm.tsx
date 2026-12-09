import { useState, type FormEvent } from 'react';
import type { ApiError, ExamInput } from '../types';
import { todayString } from '../utils/format';
import { Field, inputClass } from './Field';

interface Props {
  initial?: ExamInput;
  submitLabel: string;
  onSubmit: (values: ExamInput) => Promise<void>;
}

type FormState = Record<'name' | 'subject' | 'exam_date' | 'exam_time' | 'study_start_date' | 'final_revision_days' | 'daily_max_study_hours', string>;

export function ExamForm({ initial, submitLabel, onSubmit }: Props) {
  const [values, setValues] = useState<FormState>({
    name: initial?.name ?? '',
    subject: initial?.subject ?? '',
    exam_date: initial?.exam_date ?? '',
    exam_time: initial?.exam_time ?? '',
    study_start_date: initial?.study_start_date ?? todayString(),
    final_revision_days: String(initial?.final_revision_days ?? 3),
    daily_max_study_hours: String(initial?.daily_max_study_hours ?? ''),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const set = (key: keyof FormState) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!values.name.trim()) e.name = 'Exam name is required';
    if (!values.subject.trim()) e.subject = 'Subject is required';
    if (!values.exam_date) e.exam_date = 'Exam date is required';
    else if (values.exam_date <= todayString()) e.exam_date = 'Exam date must be in the future';
    if (!values.study_start_date) e.study_start_date = 'Study start date is required';
    else if (values.exam_date && values.study_start_date >= values.exam_date) e.study_start_date = 'Study start date must be before the exam date';
    const days = Number(values.final_revision_days);
    if (!Number.isInteger(days) || days < 1 || days > 5) e.final_revision_days = 'Final revision days must be between 1 and 5';
    const hours = Number(values.daily_max_study_hours);
    if (!values.daily_max_study_hours || !(hours > 0)) e.daily_max_study_hours = 'Daily study hours must be greater than 0';
    else if (hours > 12) e.daily_max_study_hours = 'Daily study hours cannot exceed 12';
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
        subject: values.subject.trim(),
        exam_date: values.exam_date,
        exam_time: values.exam_time || null,
        study_start_date: values.study_start_date,
        final_revision_days: Number(values.final_revision_days),
        daily_max_study_hours: Number(values.daily_max_study_hours),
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
      <Field label="Exam name" error={errors.name}>
        <input className={inputClass} value={values.name} onChange={set('name')} />
      </Field>
      <Field label="Subject" error={errors.subject}>
        <input className={inputClass} value={values.subject} onChange={set('subject')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Exam date" error={errors.exam_date}>
          <input type="date" className={inputClass} value={values.exam_date} onChange={set('exam_date')} />
        </Field>
        <Field label="Exam time (optional)" error={errors.exam_time}>
          <input type="time" className={inputClass} value={values.exam_time} onChange={set('exam_time')} />
        </Field>
        <Field label="Study start date" error={errors.study_start_date}>
          <input type="date" className={inputClass} value={values.study_start_date} onChange={set('study_start_date')} />
        </Field>
        <Field label="Final revision days (1-5)" error={errors.final_revision_days}>
          <input type="number" className={inputClass} value={values.final_revision_days} onChange={set('final_revision_days')} />
        </Field>
        <Field label="Max study hours per day" error={errors.daily_max_study_hours}>
          <input type="number" step="0.25" className={inputClass} value={values.daily_max_study_hours} onChange={set('daily_max_study_hours')} />
        </Field>
      </div>
      <button disabled={submitting} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
        {submitting ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
