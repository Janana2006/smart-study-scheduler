import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import type { Project } from '../types/project';
import { formatDate } from '../utils/format';

const tabs = [
  { to: '', label: 'Overview', end: true },
  { to: '/tasks', label: 'Tasks' },
  { to: '/calendar', label: 'Calendar' },
  { to: '/settings', label: 'Settings' },
];

export function ProjectShell({ project, children }: { project: Project; children: ReactNode }) {
  return (
    <div>
      <div className="mb-4">
        <NavLink to="/projects" className="text-sm text-blue-700 hover:underline">
          ← All projects
        </NavLink>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">{project.name}</h1>
        <p className="text-sm text-slate-500">
          {project.project_type} · Deadline {formatDate(project.deadline)} · {project.priority} priority · {project.status}
        </p>
        {project.description && <p className="mt-1 max-w-3xl text-sm text-slate-600">{project.description}</p>}
      </div>
      <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Project sections">
        {tabs.map((t) => (
          <NavLink
            key={t.label}
            to={`/projects/${project.id}${t.to}`}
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
