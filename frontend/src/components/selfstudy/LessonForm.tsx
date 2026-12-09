import { useState } from 'react';
import { selfStudyPlanApi } from '../../services/selfStudyPlanApi';
import type { ApiError } from '../../types';
import type { SelfStudyPriority } from '../../types/selfStudy';
import type { PlanResult, SelfStudyLesson } from '../../types/selfStudyPlan';
import { formatMinutes } from '../../utils/format';
import { Modal } from '../calendar/Modal';

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-300';
const label = 'block text-xs font-semibold text-slate-600';

/** Add or edit a lesson inside a study plan. The schedule is updated when it is saved. */
export function LessonForm({
  planId, lesson, onClose, onSaved,
}: { planId: number; lesson?: SelfStudyLesson; onClose: () => void; onSaved: (result: PlanResult) => void }) {
  const [title, setTitle] = useState(lesson?.title ?? '');
  const [description, setDescription] = useState(lesson?.description ?? '');
  const [minutes, setMinutes] = useState(lesson?.estimated_minutes ?? 120);
  const [priority, setPriority] = useState<SelfStudyPriority>(lesson?.priority ?? 'Medium');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    if (!title.trim()) return setError('Give the lesson a title.');
    if (!Number.isFinite(minutes) || minutes < 5) return setError('The lesson must be at least 5 minutes long.');

    const body = { title: title.trim(), description: description || null, estimated_minutes: Math.round(minutes), priority };
    setBusy(true);
    try {
      onSaved(lesson ? await selfStudyPlanApi.updateLesson(planId, lesson.id, body) : await selfStudyPlanApi.addLesson(planId, body));
    } catch (e) {
      const err = e as ApiError;
      setError(err.errors?.estimated_minutes?.[0] ?? err.errors?.title?.[0] ?? err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={lesson ? 'Edit lesson' : 'Add lesson'} onClose={onClose}>
      <div data-testid="lesson-form" className="space-y-3">
        <div>
          <label className={label} htmlFor="lf-title">Lesson title</label>
          <input id="lf-title" className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Object-oriented programming" autoFocus />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="lf-minutes">Time needed (minutes)</label>
            <input id="lf-minutes" type="number" min={5} step={5} className={input} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
            {minutes >= 5 && <p className="mt-0.5 text-[11px] text-slate-500">{formatMinutes(Math.round(minutes))}</p>}
          </div>
          <div>
            <label className={label} htmlFor="lf-priority">Priority</label>
            <select id="lf-priority" className={input} value={priority} onChange={(e) => setPriority(e.target.value as SelfStudyPriority)}>
              {['Low', 'Medium', 'High'].map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className={label} htmlFor="lf-description">Notes</label>
          <textarea id="lf-description" rows={2} className={input} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <p className="text-xs text-slate-500">Saving schedules this lesson in your free time, at the hours per day of the plan, before its end date.</p>

        {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</p>}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
          <button type="button" disabled={busy} onClick={save} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">
            {busy ? 'Saving…' : lesson ? 'Save lesson' : 'Add lesson'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
