import { Link } from 'react-router-dom';
import type { SelfStudyPlan } from '../../types/selfStudyPlan';
import { formatDate, formatMinutes } from '../../utils/format';
import { formatHM, type ClockFormat } from '../../utils/time';

const STATUS_STYLE: Record<string, string> = {
  Ahead: 'bg-emerald-100 text-emerald-800',
  'On Track': 'bg-blue-100 text-blue-800',
  Behind: 'bg-red-100 text-red-800',
  Completed: 'bg-emerald-100 text-emerald-800',
};

/** A study plan on the Self Study dashboard: end date, hours per day, lessons and progress. */
export function PlanCard({ plan, format }: { plan: SelfStudyPlan; format: ClockFormat }) {
  return (
    <article data-testid={`plan-${plan.id}`} aria-label={plan.name} className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-teal-500 to-sky-500" />
      <div className="pl-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold tracking-wider text-teal-800 ring-1 ring-teal-200">STUDY PLAN</span>
          {plan.progress_status && <span data-testid="plan-status" className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${STATUS_STYLE[plan.progress_status]}`}>{plan.progress_status}</span>}
          <span className="text-[11px] text-slate-500">{plan.category} · {plan.priority} priority</span>
        </div>

        <h3 className="mt-1.5 text-lg font-bold text-slate-900">{plan.name}</h3>
        {plan.description && <p className="text-sm text-slate-600">{plan.description}</p>}
        <p className="mt-1 text-sm text-slate-600">
          Until {formatDate(plan.end_date)} · {plan.days_remaining} {plan.days_remaining === 1 ? 'day' : 'days'} left · {plan.daily_hours} h a day
        </p>

        <div className="mt-2" aria-label="Plan progress">
          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-gradient-to-r from-teal-500 to-sky-500" style={{ width: `${plan.actual_progress}%` }} />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {plan.actual_progress}% done (expected {plan.expected_progress}% by today) · {formatMinutes(plan.completed_minutes)} of {formatMinutes(plan.total_minutes)}
          </p>
        </div>

        <p className="mt-1 text-xs text-slate-500">
          {plan.lessons_total === 0 ? 'No lessons yet. Open the plan to add them.' : `${plan.lessons_completed}/${plan.lessons_total} lessons · ${plan.sessions_pending} sessions to do`}
          {plan.next_session && <> · Next: {formatDate(plan.next_session.date, { weekday: 'short', day: 'numeric', month: 'short' })} {formatHM(plan.next_session.start_time, format)}</>}
        </p>
        {plan.overload_warning && plan.overload_message && <p role="alert" className="mt-1 text-xs font-medium text-orange-700">{plan.overload_message}</p>}

        <Link to={`/self-study/plans/${plan.id}`} className="mt-3 inline-block rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100">
          {plan.lessons_total === 0 ? 'Add lessons' : 'Open plan'}
        </Link>
      </div>
    </article>
  );
}
