import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { ProjectShell } from '../components/ProjectShell';
import { useClockFormat } from '../hooks/useClockFormat';
import { useProject } from '../hooks/useProject';
import { todayString } from '../utils/format';
import { formatHM } from '../utils/time';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Month view built from the project's real sessions, task due dates and deadline. */
export default function ProjectCalendarPage() {
  const { projectId } = useParams();
  const { project, loading, error, reload } = useProject(projectId);
  const format = useClockFormat();
  const now = new Date();
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });

  const byDate = useMemo(() => {
    const map = new Map<string, { sessions: string[]; due: string[] }>();
    const slot = (d: string) => map.get(d) ?? map.set(d, { sessions: [], due: [] }).get(d)!;
    (project?.sessions ?? []).forEach((s) => slot(s.scheduled_date).sessions.push(`${formatHM(s.start_time, format)} ${s.title}${s.status === 'Completed' ? ' ✓' : ''}`));
    (project?.tasks ?? []).forEach((t) => t.due_date && t.status !== 'Skipped' && slot(t.due_date).due.push(t.title));
    return map;
  }, [project, format]);

  if (loading) return <Spinner label="Loading calendar…" />;
  if (error || !project) return <ErrorMessage message={error ?? 'Project not found.'} onRetry={reload} />;

  const first = new Date(cursor.year, cursor.month, 1);
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array<null>(first.getDay()).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${cursor.year}-${pad(cursor.month + 1)}-${pad(i + 1)}`),
  ];
  const label = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const move = (delta: number) => setCursor((c) => {
    const d = new Date(c.year, c.month + delta, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  return (
    <ProjectShell project={project}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">{label}</h2>
        <div className="flex gap-2 text-sm">
          <button onClick={() => move(-1)} aria-label="Previous month" className="rounded-lg border border-slate-300 px-3 py-1.5">‹</button>
          <button onClick={() => setCursor({ year: now.getFullYear(), month: now.getMonth() })} className="rounded-lg border border-slate-300 px-3 py-1.5">Today</button>
          <button onClick={() => move(1)} aria-label="Next month" className="rounded-lg border border-slate-300 px-3 py-1.5">›</button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div className="grid min-w-[44rem] grid-cols-7 gap-px rounded-xl bg-slate-200 text-xs ring-1 ring-slate-200">
          {WEEKDAYS.map((d) => (
            <div key={d} className="bg-slate-50 p-2 text-center font-semibold text-slate-500">{d}</div>
          ))}
          {cells.map((date, i) => {
            if (!date) return <div key={`b${i}`} className="min-h-24 bg-slate-50" />;
            const info = byDate.get(date);
            const isToday = date === todayString();
            const isDeadline = date === project.deadline;
            return (
              <div key={date} className={`min-h-24 bg-white p-1.5 ${isToday ? 'ring-2 ring-inset ring-blue-500' : ''}`} data-testid={`day-${date}`}>
                <div className="flex items-center justify-between">
                  <span className={`font-semibold ${isToday ? 'text-blue-700' : 'text-slate-700'}`}>{Number(date.slice(8))}</span>
                  {isDeadline && <span className="rounded bg-red-100 px-1 text-[10px] font-bold text-red-700">DEADLINE</span>}
                </div>
                {info?.sessions.slice(0, 2).map((s) => (
                  <p key={s} className="mt-1 truncate rounded bg-blue-50 px-1 text-blue-800" title={s}>{s}</p>
                ))}
                {info && info.sessions.length > 2 && <p className="text-slate-500">+{info.sessions.length - 2} more</p>}
                {info?.due.map((t) => (
                  <p key={t} className="mt-1 truncate rounded bg-amber-50 px-1 text-amber-800" title={`Due: ${t}`}>Due: {t}</p>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      {(project.sessions?.length ?? 0) === 0 && (
        <p className="mt-4 text-sm text-slate-500">No sessions scheduled yet. Generate a project plan from the Overview tab.</p>
      )}
    </ProjectShell>
  );
}
