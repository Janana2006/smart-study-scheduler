import { Link } from 'react-router-dom';
import type { Project } from '../types/project';
import { formatDate, formatMinutes, formatPercent } from '../utils/format';
import { ProgressBar } from './ProgressBar';
import { ProjectStatusBadge } from './ProjectStatusBadge';

export function ProjectCard({ project }: { project: Project }) {
  const p = project.progress;
  return (
    <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            <Link to={`/projects/${project.id}`} className="hover:text-blue-700">
              {project.name}
            </Link>
          </h2>
          <p className="text-sm text-slate-500">
            {project.project_type} · {project.priority} priority · {project.status}
          </p>
        </div>
        <ProjectStatusBadge status={p.progress_status} />
      </div>

      <p className="mt-3 text-sm text-slate-600">
        Deadline {formatDate(project.deadline)} · <strong>{p.days_remaining}</strong> days remaining
      </p>

      <div className="mt-4">
        <div className="mb-1 flex justify-between text-sm">
          <span className="text-slate-600">Actual {formatPercent(p.actual_progress)}</span>
          <span className="text-slate-500">Expected {formatPercent(p.expected_progress)}</span>
        </div>
        <ProgressBar value={p.actual_progress} expected={p.expected_progress} label={`${project.name} progress`} />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-slate-500">Tasks</dt>
          <dd className="font-semibold">
            {p.completed_tasks}/{p.total_tasks}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Done</dt>
          <dd className="font-semibold">{formatMinutes(p.completed_minutes)}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Remaining</dt>
          <dd className="font-semibold">{formatMinutes(p.remaining_minutes)}</dd>
        </div>
      </dl>

      {(p.overdue_tasks > 0 || p.missed_tasks > 0) && (
        <p className="mt-3 text-sm text-amber-700">
          {p.overdue_tasks > 0 && `${p.overdue_tasks} overdue`}
          {p.overdue_tasks > 0 && p.missed_tasks > 0 && ' · '}
          {p.missed_tasks > 0 && `${p.missed_tasks} missed`}
        </p>
      )}
    </article>
  );
}
