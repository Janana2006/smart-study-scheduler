import type { ReactNode } from 'react';
import type { ConflictRow, DailyWorkload } from '../../types/calendar';
import { useClockFormat } from '../../hooks/useClockFormat';
import { formatHM } from '../../utils/time';
import { Modal } from './Modal';

/** A confirmation step: overloaded day, locked work, or moving a fixed event (with the affected tasks listed). */
export function ConflictWarningModal({
  title, message, affected = [], workload, confirmLabel, secondaryLabel, onConfirm, onSecondary, onCancel, children,
}: {
  title: string; message: string; affected?: ConflictRow[]; workload?: DailyWorkload; confirmLabel: string;
  secondaryLabel?: string; onConfirm: () => void; onSecondary?: () => void; onCancel: () => void; children?: ReactNode;
}) {
  const clock = useClockFormat();
  return (
    <Modal title={title} onClose={onCancel}>
      <div data-testid="conflict-warning" className="space-y-3 text-sm">
        <p className="text-slate-700">{message}</p>
        {workload && (
          <p className="rounded-lg bg-orange-50 p-2 text-orange-900">
            That day would have {workload.daily_planned_minutes} planned minutes for a capacity of {workload.capacity_minutes}.
          </p>
        )}
        {affected.length > 0 && (
          <div>
            <p className="font-semibold text-slate-800">Affected work</p>
            <ul className="mt-1 list-disc pl-5 text-slate-700">
              {affected.map((a) => <li key={`${a.source}-${a.id}`}>{a.title} ({a.date} {formatHM(a.start_time, clock)}–{formatHM(a.end_time, clock)})</li>)}
            </ul>
          </div>
        )}
        {children}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button onClick={onCancel} className="rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
          {secondaryLabel && onSecondary && (
            <button onClick={onSecondary} className="rounded-xl border border-blue-300 px-4 py-2 font-medium text-blue-700 hover:bg-blue-50">{secondaryLabel}</button>
          )}
          <button onClick={onConfirm} className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700">{confirmLabel}</button>
        </div>
      </div>
    </Modal>
  );
}
