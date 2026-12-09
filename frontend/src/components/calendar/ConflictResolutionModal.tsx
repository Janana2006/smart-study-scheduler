import type { ConflictRow, Conflicts } from '../../types/calendar';
import { useClockFormat } from '../../hooks/useClockFormat';
import { formatDate } from '../../utils/format';
import { formatHM } from '../../utils/time';
import { Modal } from './Modal';

function Rows({ title, rows, tone }: { title: string; rows: ConflictRow[]; tone: string }) {
  const format = useClockFormat();
  if (rows.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <ul className="mt-1 space-y-1">
        {rows.map((r) => (
          <li key={`${r.source}-${r.id}`} className={`rounded-lg px-2 py-1.5 text-sm ${tone}`}>
            <span className="font-medium">{r.title}</span>
            <span className="block text-xs opacity-80">{formatDate(r.date, { weekday: 'short', day: 'numeric', month: 'short' })} · {formatHM(r.start_time, format)}–{formatHM(r.end_time, format)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** New fixed event that overlaps existing work: show every conflict, then Move / Keep / Cancel. */
export function ConflictResolutionModal({
  conflicts, busy, onChoose,
}: { conflicts: Conflicts; busy?: boolean; onChoose: (action: 'move' | 'keep' | 'cancel') => void }) {
  return (
    <Modal title="Schedule conflict" onClose={() => onChoose('cancel')}>
      <div data-testid="conflict-modal" className="space-y-3">
        <p className="text-sm text-slate-700">This event conflicts with existing work. Move the affected work automatically?</p>
        <Rows title="Will be moved" rows={conflicts.movable} tone="bg-orange-50 text-orange-900" />
        <Rows title="Fixed or locked (not moved)" rows={conflicts.blocked} tone="bg-red-50 text-red-900" />
        <Rows title="Completed (kept as it is)" rows={conflicts.preserved} tone="bg-slate-50 text-slate-700" />
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button disabled={busy} onClick={() => onChoose('cancel')} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
          <button disabled={busy} onClick={() => onChoose('keep')} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Keep the conflict and let me decide</button>
          <button disabled={busy} onClick={() => onChoose('move')} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">Move affected work</button>
        </div>
      </div>
    </Modal>
  );
}
