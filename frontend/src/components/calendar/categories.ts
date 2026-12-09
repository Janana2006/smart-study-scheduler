import type { CalendarItem, Category, EventType } from '../../types/calendar';

/** Calendar colours: lecture orange, exam study blue, revision purple, project green, review dark green, past paper yellow, appointment red, unavailable gray. */
export const CATEGORY_STYLE: Record<Category, { label: string; card: string; swatch: string; bar: string }> = {
  lecture: { label: 'Lecture', card: 'bg-orange-100 border-orange-500 text-orange-950', swatch: 'bg-orange-400', bar: 'bg-orange-400' },
  exam: { label: 'Exam', card: 'bg-rose-100 border-rose-600 text-rose-950', swatch: 'bg-rose-500', bar: 'bg-rose-500' },
  exam_study: { label: 'Exam study', card: 'bg-blue-100 border-blue-500 text-blue-950', swatch: 'bg-blue-500', bar: 'bg-blue-500' },
  self_study: { label: 'Self study', card: 'bg-teal-100 border-teal-500 text-teal-950', swatch: 'bg-teal-500', bar: 'bg-teal-500' },
  exam_revision: { label: 'Exam revision', card: 'bg-purple-100 border-purple-500 text-purple-950', swatch: 'bg-purple-500', bar: 'bg-purple-500' },
  project_work: { label: 'Project work', card: 'bg-green-100 border-green-500 text-green-950', swatch: 'bg-green-500', bar: 'bg-green-500' },
  project_review: { label: 'Project review', card: 'bg-emerald-200 border-emerald-800 text-emerald-950', swatch: 'bg-emerald-800', bar: 'bg-emerald-800' },
  past_paper: { label: 'Past paper', card: 'bg-yellow-100 border-yellow-500 text-yellow-950', swatch: 'bg-yellow-400', bar: 'bg-yellow-400' },
  fixed_appointment: { label: 'Fixed appointment', card: 'bg-red-100 border-red-600 text-red-950', swatch: 'bg-red-500', bar: 'bg-red-500' },
  unavailable: { label: 'Unavailable', card: 'bg-slate-200 border-slate-500 text-slate-800', swatch: 'bg-slate-400', bar: 'bg-slate-400' },
};

export const SLEEP_STYLE = { swatch: 'bg-slate-700', bar: 'bg-slate-700' };

export const TYPE_LABEL: Record<EventType, string> = {
  lecture: 'Lecture', exam: 'Exam', project_deadline: 'Project deadline', dentist: 'Dentist appointment', job: 'Job shift',
  unavailable: 'Unavailable', meeting: 'Meeting', study: 'Exam study', self_study: 'Self study', revision: 'Exam revision', project_work: 'Project work',
  past_paper: 'Past paper', final_revision: 'Final revision', final_review: 'Final review', project_review: 'Project review',
};

export const FIXED_TYPES: EventType[] = ['lecture', 'dentist', 'job', 'meeting', 'unavailable'];
export const WORK_TYPES: EventType[] = ['self_study', 'study', 'revision', 'past_paper', 'project_work', 'project_review'];

/** Classes for one calendar block: category colour, then status overrides (completed faded, rescheduled light orange). */
export function eventClasses(item: Pick<CalendarItem, 'category' | 'status' | 'is_fixed' | 'has_conflict'>): string {
  const base = CATEGORY_STYLE[item.category]?.card ?? CATEGORY_STYLE.exam_study.card;
  if (item.status === 'Rescheduled') return 'bg-orange-50 border-orange-300 border-dashed text-orange-800 opacity-80';
  const parts = [base];
  if (item.status === 'Completed') parts.push('opacity-50');
  if (item.status === 'Missed') parts.push('border-dashed ring-1 ring-red-400');
  if (item.has_conflict) parts.push('ring-2 ring-red-500');
  return parts.join(' ');
}
