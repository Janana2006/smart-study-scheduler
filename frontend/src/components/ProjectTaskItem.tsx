import { useState } from 'react';
import type { ProjectTask } from '../types/project';
import { formatDate, formatMinutes, todayString } from '../utils/format';
import { Field, inputClass } from './Field';
import { ProgressBar } from './ProgressBar';

interface Props {
  task: ProjectTask;
  busy?: boolean;
  maxDate?: string;
  onComplete: (t: ProjectTask) => void;
  onUncomplete: (t: ProjectTask) => void;
  onMiss: (t: ProjectTask) => void;
  onReschedule: (t: ProjectTask, dueDate: string) => void;
  onEdit?: (t: ProjectTask) => void;
  onDelete?: (t: ProjectTask) => void;
}

const statusStyle: Record<string, string> = {
  'Not started': 'bg-slate-100 text-slate-700',
  'In progress': 'bg-blue-100 text-blue-800',
  Completed: 'bg-emerald-100 text-emerald-800',
  Missed: 'bg-red-100 text-red-800',
  Skipped: 'bg-slate-100 text-slate-500',
};

export function ProjectTaskItem({ task, busy, maxDate, onComplete, onUncomplete, onMiss, onReschedule, onEdit, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(task.due_date && task.due_date >= todayString() ? task.due_date : todayString());
  const [error, setError] = useState('');

  const done = task.status === 'Completed';
  const canMiss = task.status === 'Not started' || task.status === 'In progress';

  function save() {
    if (!date) return setError('Pick a new due date.');
    if (date < todayString()) return setError('The new due date cannot be in the past.');
    if (maxDate && date > maxDate) return setError('The new due date cannot be after the project deadline.');
    setError('');
    onReschedule(task, date);
    setOpen(false);
  }

  return (
    <li className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-5 w-5 cursor-pointer accent-blue-600"
          checked={done}
          disabled={busy || task.status === 'Skipped'}
          aria-label={`Mark ${task.title} complete`}
          onChange={(e) => (e.target.checked ? onComplete(task) : onUncomplete(task))}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className={`font-semibold ${done ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{task.title}</h3>
              {task.description && <p className="text-sm text-slate-500">{task.description}</p>}
              <p className="mt-1 text-xs text-slate-500">
                {task.priority} priority · {formatMinutes(task.completed_minutes)} / {formatMinutes(task.estimated_minutes)}
                {task.due_date && (
                  <span className={task.is_overdue ? 'font-semibold text-red-700' : ''}>
                    {' '}
                    · Due {formatDate(task.due_date)}
                    {task.is_overdue ? ' (overdue)' : ''}
                  </span>
                )}
              </p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusStyle[task.status]}`}>{task.status}</span>
          </div>

          <div className="mt-3">
            <ProgressBar value={task.progress_percent} label={`${task.title} completion`} />
          </div>

          <div className="mt-2 flex flex-wrap gap-3 text-sm">
            {canMiss && (
              <button disabled={busy} onClick={() => onMiss(task)} className="font-medium text-red-700 hover:underline disabled:opacity-50">
                Miss
              </button>
            )}
            {!done && (
              <button disabled={busy} onClick={() => setOpen((o) => !o)} className="font-medium text-blue-700 hover:underline disabled:opacity-50">
                Reschedule
              </button>
            )}
            {onEdit && (
              <button onClick={() => onEdit(task)} className="font-medium text-blue-700 hover:underline">
                Edit
              </button>
            )}
            {onDelete && (
              <button onClick={() => onDelete(task)} className="font-medium text-red-700 hover:underline">
                Delete
              </button>
            )}
          </div>

          {open && (
            <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3">
              <Field label="New due date">
                <input type="date" className={inputClass} value={date} min={todayString()} max={maxDate} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <button onClick={save} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700">
                Save date
              </button>
              <button onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700">
                Cancel
              </button>
              {error && (
                <p role="alert" className="w-full text-sm text-red-600">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
