import type { TimetableEntry } from '../../types/timetable';
import { formatDate, formatMinutes } from '../../utils/format';
import { formatHM, type ClockFormat } from '../../utils/time';
import { CATEGORY_STYLE } from '../calendar/categories';
import { EntryStatusPill, OriginBadge } from './OriginBadge';

export interface EntryHandlers {
  onComplete: (e: TimetableEntry) => void;
  onUncomplete: (e: TimetableEntry) => void;
  onMiss: (e: TimetableEntry) => void;
  onReschedule: (e: TimetableEntry) => void;
  onEdit: (e: TimetableEntry) => void;
  onDelete: (e: TimetableEntry) => void;
}

const btn = 'rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50';

export function TimetableEntryCard({ entry, format, busy, handlers }: { entry: TimetableEntry; format: ClockFormat; busy: boolean; handlers: EntryHandlers }) {
  const done = entry.status === 'Completed';
  const dim = done || entry.status === 'Rescheduled' || entry.status === 'Cancelled';
  const accent = CATEGORY_STYLE[entry.category]?.bar ?? 'bg-slate-400';
  const end = entry.end_time === '00:00' ? '24:00' : entry.end_time;
  const a = entry.actions;

  return (
    <li data-testid={`entry-${entry.id}`} className="flex gap-3">
      <div className="w-24 shrink-0 pt-3 text-right text-xs font-semibold text-slate-500">
        <div>{formatHM(entry.start_time, format)}</div>
        <div className="font-normal text-slate-400">{formatHM(end, format)}</div>
      </div>

      <div className={`relative flex-1 overflow-hidden rounded-2xl border bg-white p-3 shadow-sm ${entry.status === 'Missed' ? 'border-dashed border-red-300' : 'border-slate-200'} ${dim ? 'opacity-70' : ''}`}>
        <span aria-hidden className={`absolute inset-y-0 left-0 w-1.5 ${accent}`} />
        <div className="pl-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {entry.event_type === 'self_study' && <span data-testid="label-self-study" className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold tracking-wider text-teal-800 ring-1 ring-teal-200">SELF STUDY</span>}
            <OriginBadge origin={entry.origin} />
            <EntryStatusPill status={entry.status} />
            {entry.is_locked && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Locked</span>}
            <span className="text-[11px] text-slate-400">{entry.event_type === 'self_study' ? (entry.study_category ?? 'General learning') : CATEGORY_STYLE[entry.category]?.label} · {formatMinutes(entry.minutes)}</span>
          </div>

          <h3 className={`mt-1 text-sm font-bold text-slate-900 ${done ? 'line-through decoration-slate-400' : ''}`}>{entry.title}</h3>
          {(entry.related_name || entry.lesson || entry.task || entry.plan_lesson) && (
            <p className="text-xs text-slate-500">
              {[entry.related_name, entry.lesson?.title, entry.task?.title, entry.plan_lesson?.title].filter(Boolean).join(' · ')}
            </p>
          )}
          {entry.notes && <p className="mt-0.5 text-xs text-slate-500">{entry.notes}</p>}
          {entry.reschedule_reason && (
            <p className="mt-1 text-xs text-orange-700">
              Moved: {entry.reschedule_reason}
              {entry.original && <> (was {formatDate(entry.original.date, { day: 'numeric', month: 'short' })} {formatHM(entry.original.start_time, format)}–{formatHM(entry.original.end_time, format)})</>}
            </p>
          )}
          {entry.has_conflict && (
            <p role="alert" className="mt-1 text-xs font-medium text-red-700">Overlaps: {entry.conflicts_with.map((c) => c.title).join(', ')}</p>
          )}

          {(a.can_complete || a.can_uncomplete || a.can_miss || a.can_reschedule || a.can_edit || a.can_delete) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {a.can_complete && <button disabled={busy} onClick={() => handlers.onComplete(entry)} className={`${btn} border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100`}>✓ Complete</button>}
              {a.can_uncomplete && <button disabled={busy} onClick={() => handlers.onUncomplete(entry)} className={`${btn} border-slate-300 text-slate-700 hover:bg-slate-50`}>Undo</button>}
              {a.can_miss && <button disabled={busy} onClick={() => handlers.onMiss(entry)} className={`${btn} border-red-300 text-red-700 hover:bg-red-50`}>Missed</button>}
              {a.can_reschedule && <button disabled={busy} onClick={() => handlers.onReschedule(entry)} className={`${btn} border-blue-300 text-blue-700 hover:bg-blue-50`}>Reschedule</button>}
              {a.can_edit && <button disabled={busy} onClick={() => handlers.onEdit(entry)} className={`${btn} border-slate-300 text-slate-700 hover:bg-slate-50`}>Edit</button>}
              {a.can_delete && <button disabled={busy} onClick={() => handlers.onDelete(entry)} className={`${btn} border-slate-300 text-slate-500 hover:bg-slate-50`}>Delete</button>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
