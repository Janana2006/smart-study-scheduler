import { useState } from 'react';
import type { RescheduleInput, StudySession } from '../types';
import { useClockFormat } from '../hooks/useClockFormat';
import { formatMinutes, todayString } from '../utils/format';
import { formatHM } from '../utils/time';
import { Field, inputClass } from './Field';

interface Props {
  session: StudySession;
  busy?: boolean;
  onComplete: (s: StudySession) => void;
  onUncomplete: (s: StudySession) => void;
  onMiss: (s: StudySession) => void;
  onReschedule: (s: StudySession, payload: RescheduleInput) => void;
}

const statusStyle: Record<string, string> = {
  Pending: 'bg-slate-100 text-slate-700',
  'In Progress': 'bg-blue-100 text-blue-800',
  Completed: 'bg-emerald-100 text-emerald-800',
  Missed: 'bg-red-100 text-red-800',
  Skipped: 'bg-slate-100 text-slate-500',
};

export function SessionItem({ session, busy, onComplete, onUncomplete, onMiss, onReschedule }: Props) {
  const format = useClockFormat();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ scheduled_date: session.scheduled_date, start_time: session.start_time, end_time: session.end_time });
  const [error, setError] = useState('');

  const done = session.status === 'Completed';
  const canMiss = session.status === 'Pending' || session.status === 'In Progress';
  const canReschedule = !done && session.status !== 'Skipped';
  const checkable = session.status !== 'Skipped';

  function submitReschedule() {
    if (!form.scheduled_date || !form.start_time || !form.end_time) return setError('Date, start time and end time are required.');
    if (form.scheduled_date < todayString()) return setError('The new date cannot be in the past.');
    if (form.end_time <= form.start_time) return setError('End time must be after start time.');
    setError('');
    onReschedule(session, form);
    setOpen(false);
  }

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5 cursor-pointer accent-blue-600"
          checked={done}
          disabled={busy || !checkable}
          aria-label={`Mark ${session.title} complete`}
          onChange={(e) => (e.target.checked ? onComplete(session) : onUncomplete(session))}
        />
        <div className="min-w-0 flex-1">
          <p className={`font-medium ${done ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{session.title}</p>
          <p className="text-sm text-slate-500">
            {formatHM(session.start_time, format)}–{formatHM(session.end_time, format)} · {formatMinutes(session.estimated_minutes)} · {session.type}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusStyle[session.status]}`}>{session.status}</span>
            {canMiss && (
              <button disabled={busy} onClick={() => onMiss(session)} className="text-xs font-medium text-red-700 hover:underline disabled:opacity-50">
                Miss
              </button>
            )}
            {canReschedule && (
              <button disabled={busy} onClick={() => setOpen((o) => !o)} className="text-xs font-medium text-blue-700 hover:underline disabled:opacity-50">
                Reschedule
              </button>
            )}
          </div>
        </div>
      </div>

      {open && (
        <div className="mt-3 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">
          <Field label="New date">
            <input type="date" className={inputClass} value={form.scheduled_date} min={todayString()} onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })} />
          </Field>
          <Field label="Start time">
            <input type="time" className={inputClass} value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          </Field>
          <Field label="End time">
            <input type="time" className={inputClass} value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          </Field>
          {error && (
            <p role="alert" className="text-sm text-red-600 sm:col-span-3">
              {error}
            </p>
          )}
          <div className="flex gap-2 sm:col-span-3">
            <button onClick={submitReschedule} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
              Save new time
            </button>
            <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700">
              Cancel
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
