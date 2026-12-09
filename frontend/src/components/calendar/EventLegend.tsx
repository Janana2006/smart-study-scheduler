import { CATEGORY_STYLE } from './categories';

const chip = 'inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/80 px-2.5 py-1 shadow-sm backdrop-blur';

export function EventLegend() {
  const entries = Object.entries(CATEGORY_STYLE).filter(([key]) => key !== 'exam');
  return (
    <div data-testid="event-legend" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
      {entries.map(([key, s]) => (
        <span key={key} className={chip}><span className={`h-2.5 w-2.5 rounded-full ${s.swatch}`} />{s.label}</span>
      ))}
      <span className={chip}><span className="h-2.5 w-2.5 rounded-full border border-slate-300 bg-slate-100 opacity-50" />Completed (faded)</span>
      <span className={chip}><span className="h-2.5 w-2.5 rounded-full border border-dashed border-orange-300 bg-orange-50" />Rescheduled</span>
      <span className={chip}><span className="h-2.5 w-2.5 rounded-full border border-dashed border-red-400 bg-white" />Missed</span>
      <span className={chip}><span className="h-2.5 w-2.5 rounded-full border border-emerald-400 bg-emerald-50" />Free time</span>
      <span className={chip}>🔒 Fixed · Flexible = can be moved</span>
    </div>
  );
}