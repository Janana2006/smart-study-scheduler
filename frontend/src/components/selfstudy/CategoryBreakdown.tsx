import type { SelfStudyCategoryProgress } from '../../types/selfStudyProgress';
import { formatMinutes } from '../../utils/format';

/** Progress per category (Coding practice, Reading, ...). */
export function CategoryBreakdown({ categories }: { categories: SelfStudyCategoryProgress[] }) {
  return (
    <section aria-label="Progress by category" data-testid="category-breakdown" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">By category</h3>
      {categories.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">No sessions yet.</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {categories.map((c) => (
            <li key={c.category} data-testid={`category-${c.category}`}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium text-slate-800">{c.category}</span>
                <span className="text-xs text-slate-500">{formatMinutes(c.completed_minutes)} of {formatMinutes(c.planned_minutes)} · {c.percent.toFixed(0)}%</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-teal-100"><div className="h-full rounded-full bg-teal-500" style={{ width: `${Math.min(100, c.percent)}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
