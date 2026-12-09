import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, Spinner } from '../components/Feedback';
import { examApi } from '../services';
import { projectApi } from '../services/projectApi';
import type { Exam } from '../types';
import type { Project } from '../types/project';
import { useClockFormat } from '../hooks/useClockFormat';
import { formatDate } from '../utils/format';
import { formatHM } from '../utils/time';

/**
 * Future-ready "All Tasks" view. Exams and projects are fetched from their own APIs and shown in
 * separate sections; records from the two modules are never mixed in the database.
 */
export default function AllTasksPage() {
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [errors, setErrors] = useState<{ exams?: string; projects?: string }>({});

  useEffect(() => {
    examApi.list().then(setExams).catch((e) => { setExams([]); setErrors((x) => ({ ...x, exams: e.message })); });
    projectApi.list().then(setProjects).catch((e) => { setProjects([]); setErrors((x) => ({ ...x, projects: e.message })); });
  }, []);

  if (!exams || !projects) return <Spinner label="Loading your tasks…" />;

  const examItems = exams.flatMap((e) => e.upcoming_sessions.map((s) => ({ key: `e${s.id}`, to: `/exams/${e.id}/study-plan`, source: e.name, ...s })));
  const projectItems = projects.flatMap((p) => p.upcoming_sessions.map((s) => ({ key: `p${s.id}`, to: `/projects/${p.id}`, source: p.name, ...s })));
  const sort = <T extends { scheduled_date: string; start_time: string }>(a: T, b: T) => `${a.scheduled_date} ${a.start_time}`.localeCompare(`${b.scheduled_date} ${b.start_time}`);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">All tasks</h1>
        <p className="text-sm text-slate-500">Upcoming work across your exams and projects. They are tracked separately.</p>
      </div>

      <Section title="Exam study sessions" error={errors.exams} empty="No upcoming exam sessions." items={examItems.sort(sort)} />
      <Section title="Project sessions" error={errors.projects} empty="No upcoming project sessions." items={projectItems.sort(sort)} />

      {exams.length === 0 && projects.length === 0 && !errors.exams && !errors.projects && (
        <EmptyState title="Nothing to do yet" message="Create an exam or a project to see your tasks here." actionLabel="Create a project" actionTo="/projects/new" />
      )}
    </div>
  );
}

function Section({ title, items, empty, error }: {
  title: string;
  empty: string;
  error?: string;
  items: { key: string; to: string; source: string; title: string; scheduled_date: string; start_time: string; end_time: string }[];
}) {
  const format = useClockFormat();
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-slate-900">{title}</h2>
      {error ? (
        <p role="alert" className="text-sm text-red-600">{error}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.key} className="rounded-xl border border-slate-200 bg-white p-3">
              <Link to={i.to} className="font-medium text-slate-900 hover:text-blue-700">{i.title}</Link>
              <p className="text-sm text-slate-500">{i.source} · {formatDate(i.scheduled_date)} {formatHM(i.start_time, format)}–{formatHM(i.end_time, format)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
