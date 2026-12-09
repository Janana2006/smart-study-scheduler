import { TYPE_LABEL } from './categories';
import type { EventType } from '../../types/calendar';

export interface FilterState {
  type: string; status: string; includeFixed: boolean; showFree: boolean;
}

export const DEFAULT_FILTERS: FilterState = { type: '', status: '', includeFixed: true, showFree: true };

const sel = 'rounded-full border border-indigo-100 bg-white px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-300';

export function CalendarFilters({ value, onChange }: { value: FilterState; onChange: (v: FilterState) => void }) {
  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });
  return (
    <div role="group" aria-label="Calendar filters" className="flex flex-wrap items-center gap-3 rounded-2xl border border-indigo-100 bg-white/70 px-4 py-2 text-sm text-slate-700 shadow-sm backdrop-blur">
      <label className="inline-flex items-center gap-1.5">Type
        <select aria-label="Filter by type" className={sel} value={value.type} onChange={(e) => set({ type: e.target.value })}>
          <option value="">All</option>
          {(Object.keys(TYPE_LABEL) as EventType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </select>
      </label>
      <label className="inline-flex items-center gap-1.5">Status
        <select aria-label="Filter by status" className={sel} value={value.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">All</option>
          {['Pending', 'In Progress', 'Completed', 'Missed', 'Rescheduled'].map((s) => <option key={s}>{s}</option>)}
        </select>
      </label>
      <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={value.includeFixed} onChange={(e) => set({ includeFixed: e.target.checked })} /> Fixed events</label>
      <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={value.showFree} onChange={(e) => set({ showFree: e.target.checked })} /> Free time</label>
    </div>
  );
}