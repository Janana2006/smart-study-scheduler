import type { MovedRow, RescheduleSummaryData } from '../../types/calendar';
import { useClockFormat } from '../../hooks/useClockFormat';
import { formatDate, formatMinutes } from '../../utils/format';
import { formatHM, type ClockFormat } from '../../utils/time';
import { Modal } from './Modal';

const where = (r: MovedRow['to'], f: ClockFormat) => (r ? `${formatDate(r.date, { day: 'numeric', month: 'long' })}, ${formatHM(r.start_time, f)}–${formatHM(r.end_time, f)}` : '');

/** What was moved (old and new time), what could not be moved, and what was kept as it was. */
export function RescheduleSummary({ summary, onClose }: { summary: RescheduleSummaryData; onClose: () => void }) {
  const format = useClockFormat();
  const n = summary.moved.length;
  return (
    <Modal title="Reschedule summary" onClose={onClose}>
      <div data-testid="reschedule-summary" className="space-y-3 text-sm">
        {summary.notice && <p className="rounded-lg bg-orange-50 p-2 font-medium text-orange-900">{summary.notice}</p>}

        {n > 0 && (
          <div>
            <p className="font-semibold text-slate-800">{n} {n === 1 ? 'session was' : 'sessions were'} moved:</p>
            <ul className="mt-1 space-y-1">
              {summary.moved.map((m, i) => (
                <li key={i} className="rounded-lg bg-slate-50 p-2">
                  <span className="font-medium">{m.title}</span> → {where(m.to, format)}
                  <span className="block text-xs text-slate-500">
                    Was {formatDate(m.from.date, { day: 'numeric', month: 'short' })} {formatHM(m.from.start_time, format)}–{formatHM(m.from.end_time, format)} · {m.reason} · {formatMinutes(m.minutes)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {summary.unresolved.length > 0 && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-900">
            <p className="font-semibold">Your remaining work cannot fit into the available time before the deadline.</p>
            <ul className="mt-1 space-y-1">
              {summary.unresolved.map((u, i) => (
                <li key={i}>
                  <span className="font-medium">{u.title}</span> ({u.affected.name})
                  <span className="block text-xs">
                    Remaining work {formatMinutes(u.remaining_work_minutes ?? u.minutes)} · available {formatMinutes(u.available_minutes ?? 0)} ·
                    needs about {formatMinutes(u.required_additional_minutes_per_day ?? 0)} more per day
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {n === 0 && summary.unresolved.length === 0 && <p className="text-slate-600">Nothing needed to be moved.</p>}
        {summary.preserved.length > 0 && <p className="text-xs text-slate-500">Completed work kept as it was: {summary.preserved.map((p) => p.title).join(', ')}.</p>}
        {summary.blocked.length > 0 && <p className="text-xs text-slate-500">Fixed or locked items were not moved: {summary.blocked.map((p) => p.title).join(', ')}.</p>}

        <div className="flex justify-end">
          <button onClick={onClose} className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700">OK</button>
        </div>
      </div>
    </Modal>
  );
}
