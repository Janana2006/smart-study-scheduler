import type { SelfStudyTask } from '../../types/selfStudy';
import { formatDate, formatMinutes } from '../../utils/format';
import { formatHM, type ClockFormat } from '../../utils/time';

export interface SelfStudyHandlers {
  onComplete: (t: SelfStudyTask) => void;
  onUncomplete: (t: SelfStudyTask) => void;
  onMiss: (t: SelfStudyTask) => void;
  onReschedule: (t: SelfStudyTask) => void;
  onEdit: (t: SelfStudyTask) => void;
  onDelete: (t: SelfStudyTask) => void;
}

const STATUS_STYLE: Record<string, string> = {
  Pending: 'bg-slate-100 text-slate-700',
  'In Progress': 'bg-blue-100 text-blue-800',
  Completed: 'bg-emerald-100 text-emerald-800',
  Missed: 'bg-red-100 text-red-800',
  Rescheduled: 'bg-orange-100 text-orange-800',
  Cancelled: 'bg-slate-200 text-slate-600',
};
const PRIORITY_STYLE: Record<string, string> = {
  High: 'bg-rose-100 text-rose-800',
  Medium: 'bg-amber-100 text-amber-800',
  Low: 'bg-slate-100 text-slate-600',
};
const btn = 'rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50';

/** One self-study task. The same record is shown in the Timetable and the Calendar. */
export function SelfStudyCard({ task, format, busy, handlers }: { task: SelfStudyTask; format: ClockFormat; busy: boolean; handlers: SelfStudyHandlers }) {
  const done = task.status === 'Completed';
  const dim = done || task.status === 'Rescheduled' || task.status === 'Cancelled';
  const end = task.end_time === '00:00' ? '24:00' : task.end_time;
  const a = task.actions;
  const link = [task.plan?.name, task.plan_lesson?.title, task.exam?.name, task.lesson?.title, task.project?.name, task.project_task?.title].filter(Boolean).join(' · ');

  return (
    <article data-testid={`self-study-${task.id}`} aria-label={task.title}
      className={`relative overflow-hidden rounded-2xl border bg-white p-4 shadow-sm ${task.status === 'Missed' ? 'border-dashed border-red-300' : 'border-slate-200'} ${dim ? 'opacity-70' : ''}`}>
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-teal-500" />
      <div className="pl-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold tracking-wider text-teal-800 ring-1 ring-teal-200">SELF STUDY</span>
          <span data-testid="origin" className={`rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider ring-1 ${task.origin === 'AUTO' ? 'bg-sky-100 text-sky-800 ring-sky-200' : 'bg-violet-100 text-violet-800 ring-violet-200'}`}>{task.origin}</span>
          <span data-testid="status" className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${STATUS_STYLE[task.status] ?? STATUS_STYLE.Pending}`}>{task.status}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${PRIORITY_STYLE[task.priority]}`}>{task.priority} priority</span>
          {task.is_fixed && <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-white">🔒 Fixed</span>}
          {task.is_locked && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Locked</span>}
        </div>

        <h3 className={`mt-1.5 text-base font-bold text-slate-900 ${done ? 'line-through decoration-slate-400' : ''}`}>{task.title}</h3>
        <p className="text-xs font-medium text-teal-700">{task.study_category}</p>
        {(task.description ?? task.notes) && <p className="mt-1 text-sm text-slate-600">{task.description ?? task.notes}</p>}

        <p className="mt-1.5 text-sm text-slate-600">
          {formatDate(task.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · {formatHM(task.start_time, format)}–{formatHM(end, format)} · {formatMinutes(task.estimated_minutes)}
        </p>
        {link && <p className="text-xs text-slate-500">Counts towards: {link}</p>}
        {!task.linked && task.exam === null && task.project === null && task.plan === null && <p className="text-xs text-slate-400">Not linked to an exam or project</p>}

        <div className="mt-2" aria-label="Progress">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-teal-500" style={{ width: `${task.progress_percent}%` }} />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">{formatMinutes(task.completed_minutes)} of {formatMinutes(task.estimated_minutes)} · {task.progress_percent}%</p>
        </div>

        {task.reschedule_reason && (
          <p className="mt-1 text-xs text-orange-700">
            Moved: {task.reschedule_reason}
            {task.original && <> (was {formatDate(task.original.date, { day: 'numeric', month: 'short' })} {formatHM(task.original.start_time, format)}–{formatHM(task.original.end_time, format)})</>}
          </p>
        )}
        {task.has_conflict && <p role="alert" className="mt-1 text-xs font-medium text-red-700">Overlaps: {task.conflicts_with.map((c) => c.title).join(', ')}</p>}

        <div className="mt-3 flex flex-wrap gap-1.5">
          {a.can_complete && <button disabled={busy} onClick={() => handlers.onComplete(task)} className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100`}>Complete</button>}
          {a.can_uncomplete && <button disabled={busy} onClick={() => handlers.onUncomplete(task)} className={`${btn} border-slate-300 text-slate-700 hover:bg-slate-50`}>Uncomplete</button>}
          {a.can_miss && <button disabled={busy} onClick={() => handlers.onMiss(task)} className={`${btn} border-red-300 text-red-700 hover:bg-red-50`}>Missed</button>}
          {a.can_reschedule && <button disabled={busy} onClick={() => handlers.onReschedule(task)} className={`${btn} border-blue-300 text-blue-700 hover:bg-blue-50`}>Reschedule</button>}
          {a.can_edit && <button disabled={busy} onClick={() => handlers.onEdit(task)} className={`${btn} border-slate-300 text-slate-700 hover:bg-slate-50`}>Edit</button>}
          {a.can_delete && <button disabled={busy} onClick={() => handlers.onDelete(task)} className={`${btn} border-slate-300 text-slate-500 hover:bg-slate-50`}>Delete</button>}
        </div>
      </div>
    </article>
  );
}
