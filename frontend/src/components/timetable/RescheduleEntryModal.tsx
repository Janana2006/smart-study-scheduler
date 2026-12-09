import { useState } from 'react';
import { timetableApi } from '../../services/timetableApi';
import type { ApiError } from '../../types';
import type { SchedulingErrorData, Suggestion } from '../../types/calendar';
import type { EntryRescheduleInput, TimetableEntry } from '../../types/timetable';
import { fromMinutes, toMinutes } from '../../utils/time';
import { FreeSlotPicker } from '../calendar/FreeSlotPicker';
import { Modal } from '../calendar/Modal';

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300';
const label = 'block text-xs font-semibold text-slate-600';

export function RescheduleEntryModal({
  entry, today, nowMinutes, onClose, onSaved,
}: { entry: TimetableEntry; today: string; nowMinutes: number; onClose: () => void; onSaved: (message: string) => void }) {
  const length = Math.max(15, entry.minutes);
  // suggest the same day and time, or the next quarter hour if that has already passed
  const startMin = entry.date === today && toMinutes(entry.start_time) < nowMinutes ? Math.ceil(nowMinutes / 15) * 15 : toMinutes(entry.start_time);
  const [date, setDate] = useState(entry.date < today ? today : entry.date);
  const [start, setStart] = useState(fromMinutes(Math.min(startMin, 24 * 60 - 15)));
  const [end, setEnd] = useState(fromMinutes(Math.min(startMin + length, 24 * 60 - 1)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [confirm, setConfirm] = useState<{ label: string; flag: 'confirm_overload' | 'confirm_locked' } | null>(null);

  async function save(flags: Partial<Pick<EntryRescheduleInput, 'confirm_overload' | 'confirm_locked'>> = {}) {
    setError(null);
    setSuggestions([]);
    setConfirm(null);
    if (toMinutes(end) <= toMinutes(start)) return setError('The end time must be after the start time.');

    setBusy(true);
    try {
      const r = await timetableApi.reschedule(entry.id, { scheduled_date: date, start_time: start, end_time: end, ...flags });
      onSaved(r.message);
    } catch (e) {
      const err = e as ApiError;
      const data = err.data as SchedulingErrorData | undefined;
      setError(err.errors?.scheduled_date?.[0] ?? err.message);
      setSuggestions(data?.suggestions ?? []);
      if (data?.code === 'overload_confirmation_required') setConfirm({ label: 'Move anyway', flag: 'confirm_overload' });
      if (data?.code === 'locked_confirmation_required' || data?.code === 'fixed_move_confirmation_required') setConfirm({ label: 'Move anyway', flag: 'confirm_locked' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Reschedule: ${entry.title}`} onClose={onClose}>
      <div data-testid="reschedule-form" className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="rs-date">Date</label>
            <input id="rs-date" type="date" className={input} min={today} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="rs-start">Start</label>
            <input id="rs-start" type="time" className={input} value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="rs-end">End</label>
            <input id="rs-end" type="time" className={input} value={end} onChange={(e) => setEnd(e.target.value)} />
          </div>
        </div>
        <p className="text-xs text-slate-500">The original stays in your history as “Rescheduled”. Sleep time, fixed events and other work cannot be overlapped.</p>

        {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</p>}
        {suggestions.length > 0 && (
          <FreeSlotPicker slots={suggestions} onPick={(s) => { setDate(s.date); setStart(s.start_time); setEnd(s.end_time === '24:00' ? '23:59' : s.end_time); setSuggestions([]); setError(null); }} />
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
          {confirm && (
            <button type="button" disabled={busy} onClick={() => save(confirm.flag === 'confirm_locked' ? { confirm_locked: true } : { confirm_overload: true })} className="rounded-xl border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100">{confirm.label}</button>
          )}
          <button type="button" disabled={busy} onClick={() => save()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">{busy ? 'Moving…' : 'Reschedule'}</button>
        </div>
      </div>
    </Modal>
  );
}
