import { useState } from 'react';
import { calendarApi, studySessionApi } from '../../services';
import { timetableApi } from '../../services/timetableApi';
import type { ApiError } from '../../types';
import type { CalendarItem } from '../../types/calendar';
import { formatDate } from '../../utils/format';
import { formatHM, type ClockFormat } from '../../utils/time';
import { FixedEventBadge, FlexibleEventBadge } from './badges';
import { TYPE_LABEL } from './categories';
import { Modal } from './Modal';

/** Details for any calendar item: title, date, times, type, fixed/flexible, related exam/project, status, priority, reason. */
export function LectureDetailsModal({
  item, format = '24h', onClose, onChanged, onError,
}: { item: CalendarItem; format?: ClockFormat; onClose: () => void; onChanged: (message: string) => void; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await fn();
      onChanged(message);
    } catch (e) {
      onError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  const actionable = ['study_session', 'project_session', 'calendar_event'].includes(item.source);
  const canLock = item.is_work && !item.is_fixed && ['Pending', 'In Progress'].includes(item.status) && item.source !== 'exam' && item.source !== 'project';
  const rows: [string, string | null][] = [
    ['Date', formatDate(item.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })],
    ['Start', item.all_day ? 'All day' : formatHM(item.start_time, format)],
    ['End', item.all_day ? 'All day' : formatHM(item.end_time === '00:00' ? '24:00' : item.end_time, format)],
    ['Type', TYPE_LABEL[item.event_type]],
    ['Exam / project', item.related_name],
    ['Lesson', item.lesson?.title ?? null],
    ['Task', item.task?.title ?? null],
    ['Status', item.status],
    ['Priority', item.priority],
    ['Due date', item.due_date],
    ['Notes', item.notes],
  ];

  return (
    <Modal title={item.title} onClose={onClose}>
      <div data-testid="event-details" className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          {item.is_fixed ? <FixedEventBadge /> : <FlexibleEventBadge />}
          {item.is_locked && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Locked</span>}
        </div>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-1">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd className="font-medium text-slate-800">{v}</dd></div>
          ))}
        </dl>

        {item.reschedule_reason && (
          <p className="rounded-lg bg-orange-50 p-2 text-orange-900">
            Moved: {item.reschedule_reason}
            {item.original && <> (was {formatDate(item.original.date, { day: 'numeric', month: 'short' })} {formatHM(item.original.start_time, format)}–{formatHM(item.original.end_time, format)})</>}
          </p>
        )}
        {item.has_conflict && (
          <p role="alert" className="rounded-lg bg-red-50 p-2 text-red-800">Conflicts with: {item.conflicts_with.map((c) => c.title).join(', ')}</p>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          {actionable && ['Pending', 'In Progress'].includes(item.status) && (
            <button disabled={busy} onClick={() => run(() => timetableApi.complete(item.id), 'Marked as completed.')}
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-medium text-emerald-800 hover:bg-emerald-100">✓ Mark completed</button>
          )}
          {actionable && item.status === 'Completed' && (
            <button disabled={busy} onClick={() => run(() => timetableApi.uncomplete(item.id), 'Marked as pending again.')}
              className="rounded-xl border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">Mark pending again</button>
          )}
          {item.source === 'study_session' && item.status === 'Pending' && !item.is_locked && (
            <button disabled={busy} onClick={() => run(() => studySessionApi.miss(item.source_id, true).then(() => calendarApi.rebalance().catch(() => null)), 'Marked as missed and moved to the next free slot.')}
              className="rounded-xl border border-red-300 px-3 py-1.5 font-medium text-red-700 hover:bg-red-50">Mark missed &amp; redistribute</button>
          )}
          {canLock && (
            <button disabled={busy} onClick={() => run(() => (item.is_locked ? calendarApi.unlock(item.source, item.source_id) : calendarApi.lock(item.source, item.source_id)), item.is_locked ? 'Unlocked.' : 'Locked.')}
              className="rounded-xl border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">{item.is_locked ? 'Unlock' : 'Lock'}</button>
          )}
          {item.is_locked && item.is_work && (
            <button disabled={busy} onClick={() => run(() => calendarApi.unlock(item.source, item.source_id), 'Unlocked.')}
              className="rounded-xl border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">Unlock</button>
          )}
          {item.source === 'calendar_event' && (
            <button disabled={busy} onClick={() => run(() => calendarApi.deleteEvent(item.source_id), 'Event deleted.')}
              className="rounded-xl border border-red-300 px-3 py-1.5 font-medium text-red-700 hover:bg-red-50">Delete</button>
          )}
          <button onClick={onClose} className="rounded-xl bg-blue-600 px-4 py-1.5 font-semibold text-white hover:bg-blue-700">Close</button>
        </div>
      </div>
    </Modal>
  );
}
