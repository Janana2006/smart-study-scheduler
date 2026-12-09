import { useState } from 'react';
import { selfStudyPlanApi } from '../../services/selfStudyPlanApi';
import type { ApiError } from '../../types';
import { SELF_STUDY_CATEGORIES, type SelfStudyCategory, type SelfStudyPriority } from '../../types/selfStudy';
import type { PlanInput, SelfStudyPlan } from '../../types/selfStudyPlan';
import { Modal } from '../calendar/Modal';

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-300';
const label = 'block text-xs font-semibold text-slate-600';

function daysBetween(from: string, to: string): number {
  if (!from || !to) return 0;
  return Math.max(0, Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1);
}

/**
 * Create or edit a study plan: a name, an end date and how many hours a day. The lessons are added afterwards,
 * inside the plan, and the system schedules them between today and the end date.
 */
export function PlanForm({
  plan, today, onClose, onSaved,
}: { plan?: SelfStudyPlan; today: string; onClose: () => void; onSaved: (plan: SelfStudyPlan, message: string) => void }) {
  const [name, setName] = useState(plan?.name ?? '');
  const [description, setDescription] = useState(plan?.description ?? '');
  const [category, setCategory] = useState<SelfStudyCategory>(plan?.category ?? 'General learning');
  const [priority, setPriority] = useState<SelfStudyPriority>(plan?.priority ?? 'Medium');
  const [start, setStart] = useState(plan?.start_date ?? today);
  const [end, setEnd] = useState(plan?.end_date ?? '');
  const [hours, setHours] = useState(plan?.daily_hours ?? 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const first = start > today ? start : today;
  const days = daysBetween(first, end);

  async function save() {
    setError(null);
    if (!name.trim()) return setError('Give the study plan a name.');
    if (!end) return setError('Choose the end date.');
    if (end < start) return setError('The end date must be on or after the start date.');
    if (!plan && end < today) return setError('The end date cannot be in the past.');
    if (!Number.isFinite(hours) || hours < 0.5 || hours > 12) return setError('Hours per day must be between 0.5 and 12.');

    const body: PlanInput = { name: name.trim(), description: description || null, category, priority, start_date: start, end_date: end, daily_hours: hours };
    setBusy(true);
    try {
      const r = plan ? await selfStudyPlanApi.update(plan.id, body) : await selfStudyPlanApi.create(body);
      onSaved(r.plan, r.message);
    } catch (e) {
      const err = e as ApiError;
      setError(err.errors?.end_date?.[0] ?? err.errors?.daily_hours?.[0] ?? err.errors?.name?.[0] ?? err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={plan ? 'Edit study plan' : 'Add self-study task'} onClose={onClose} wide>
      <div data-testid="plan-form" className="space-y-3">
        <div>
          <label className={label} htmlFor="pf-name">Task name</label>
          <input id="pf-name" className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Master Java" autoFocus />
        </div>
        <div>
          <label className={label} htmlFor="pf-description">Description or goal</label>
          <textarea id="pf-description" rows={2} className={input} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What do you want to be able to do at the end?" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="pf-category">Category</label>
            <select id="pf-category" className={input} value={category} onChange={(e) => setCategory(e.target.value as SelfStudyCategory)}>
              {SELF_STUDY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="pf-priority">Priority</label>
            <select id="pf-priority" className={input} value={priority} onChange={(e) => setPriority(e.target.value as SelfStudyPriority)}>
              {['Low', 'Medium', 'High'].map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="pf-start">Start date</label>
            <input id="pf-start" type="date" className={input} value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="pf-end">End date</label>
            <input id="pf-end" type="date" className={input} min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="pf-hours">Hours per day</label>
            <input id="pf-hours" type="number" min={0.5} max={12} step={0.5} className={input} value={hours} onChange={(e) => setHours(Number(e.target.value))} />
          </div>
        </div>

        {days > 0 && hours > 0 && (
          <p data-testid="plan-capacity" className="rounded-lg bg-teal-50 p-2 text-sm text-teal-900">
            {days} {days === 1 ? 'day' : 'days'} × {hours} h = up to <strong>{Math.round(days * hours * 10) / 10} hours</strong> of study. Add lessons next and the system schedules them for you.
          </p>
        )}

        {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</p>}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
          <button type="button" disabled={busy} onClick={save} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">
            {busy ? 'Saving…' : plan ? 'Save changes' : 'Create plan'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
