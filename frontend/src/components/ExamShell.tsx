import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import type { Exam } from '../types';
import { useClockFormat } from '../hooks/useClockFormat';
import { formatDate } from '../utils/format';
import { formatHM } from '../utils/time';

const tabs = [
  { to: '', label: 'Overview', end: true },
  { to: '/lessons', label: 'Lessons' },
  { to: '/study-plan', label: 'Study plan' },
  { to: '/settings', label: 'Settings' },
];

export function ExamShell({ exam, children }: { exam: Exam; children: ReactNode }) {
  const format = useClockFormat();
  return (
    <div>
      <div className="mb-4">
        <NavLink to="/exams" className="text-sm text-blue-700 hover:underline">
          ← All exams
        </NavLink>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{exam.name}</h1>
        <p className="text-sm text-slate-500">
          {exam.subject} · {formatDate(exam.exam_date)}
          {exam.exam_time ? ` at ${formatHM(exam.exam_time, format)}` : ''}
        </p>
      </div>
      <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Exam sections">
        {tabs.map((t) => (
          <NavLink
            key={t.label}
            to={`/exams/${exam.id}${t.to}`}
            end={t.end}
            className={({ isActive }) =>
              `whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${
                isActive ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`
            }
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      {children}
    </div>
  );
}
