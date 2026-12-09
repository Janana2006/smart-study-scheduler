import { useState } from 'react';
import { selfStudyApi } from '../../services/selfStudyApi';
import type { ApiError } from '../../types';
import type { ConflictRow, SchedulingErrorData, Suggestion } from '../../types/calendar';
import type { SelfStudyRescheduleInput, SelfStudyTask } from '../../types/selfStudy';
import { fromMinutes, toMinutes } from '../../utils/time';
import { FreeSlotPicker } from '../calendar/FreeSlotPicker';
import { Modal } from '../calendar/Modal';

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-300';
const label = 'block text-xs font-semibold text-slate-600';

export function SelfStudyRescheduleModal({
  task, today, nowMinutes, onClose, onSaved,
}: { task: SelfStudyTask; today: string; nowMinutes: number; onClose: () => void; onSaved: (message: string) => void }) {
  const length = Math.max(15, task.estimated_minutes);
  const startMin = task.date === today && toMinutes(task.start_time) < nowMinutes ? Math.ceil(nowMinutes / 15) * 15 : toMinutes(task.start_time);
  const [date, setDate] = useState(task.date < today ? today : task.date);
  const [start, setStart] = useState(fromMinutes(Math.min(startMin, 24 * 60 - 15)));
  const [end, setEnd] = useState(fromMinutes(Math.min(startMin + length, 24 * 60 - 1)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<ConflictRow[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [confirm, setConfirm] = useState<{ label: string; flag: 'confirm_overload' | 'confirm_locked' } | null>(null);

  async function save(flags: Partial<Pick<SelfStudyRescheduleInput, 'confirm_overload' | 'confirm_locked'>> = {}) {
    setError(null); setConflicts([]); setSuggestions([]); setConfirm(null);
    if (toMinutes(end) <= toMinutes(start)) return setError('The end time must be after the start time.');

    setBusy(true);
    try {
      const r = await selfStudyApi.reschedule(task.id, { scheduled_date: date, start_time: start, end_time: end, ...flags });
      onSaved(r.message);
    } catch (e) {
      const err = e as ApiError;
      const data = err.data as SchedulingErrorData | undefined;
      setError(err.errors?.scheduled_date?.[0] ?? err.message);
      setConflicts(Array.isArray(data?.conflicts) ? data.conflicts : []);
      setSuggestions(data?.suggestions ?? []);
      if (data?.code === 'overload_confirmation_required') setConfirm({ label: 'Move anyway', flag: 'confirm_overload' });
      if (data?.code === 'locked_confirmation_required' || data?.code === 'fixed_move_confirmation_required') setConfirm({ label: 'Move anyway', flag: 'confirm_locked' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Reschedule: ${task.title}`} onClose={onClose}>
      <div data-testid="self-study-reschedule" className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="sr-date">Date</label>
            <input id="sr-date" type="date" className={input} min={today} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="sr-start">Start</label>
            <input id="sr-start" type="time" className={input} value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="sr-end">End</label>
            <input id="sr-end" type="time" className={input} value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-slate-500">The original stays in your history as “Rescheduled”. Sleep time, lectures, appointments and other work cannot be overlapped.</p>

        {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</p>}
        {conflicts.length > 0 && (
          <ul data-testid="conflict-warning" className="list-disc rounded-lg border border-red-200 bg-red-50 p-3 pl-8 text-sm text-red-900">
            {conflicts.map((c) => <li key={`${c.source}-${c.id}`}>{c.title} · {c.start_time}–{c.end_time}</li>)}
          </ul>
        )}
        {suggestions.length > 0 && (
          <FreeSlotPicker title="Free slots you can use instead" slots={suggestions}
            onPick={(s) => { setDate(s.date); setStart(s.start_time); setEnd(s.end_time === '24:00' ? '23:59' : s.end_time); setSuggestions([]); setConflicts([]); setError(null); }} />
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
          {confirm && <button type="button" disabled={busy} onClick={() => save(confirm.flag === 'confirm_locked' ? { confirm_locked: true } : { confirm_overload: true })} className="rounded-xl border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100">{confirm.label}</button>}
          <button type="button" disabled={busy} onClick={() => save()} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">{busy ? 'Moving…' : 'Reschedule'}</button>
        </div>
      </div>
    </Modal>
  );
}
