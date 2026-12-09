import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { ProjectCard } from '../components/ProjectCard';
import { projectApi } from '../services/projectApi';
import type { ApiError } from '../types';
import type { Project } from '../types/project';

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    projectApi
      .list()
      .then(setProjects)
      .catch((e: ApiError) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  if (error) return <ErrorMessage message={error} onRetry={load} />;
  if (!projects) return <Spinner label="Loading your projects…" />;

  if (projects.length === 0) {
    return (
      <EmptyState
        title="No projects yet"
        message="Create a project (dissertation, thesis, assignment…) to break it into tasks and get a day-by-day plan."
        actionLabel="Create your first project"
        actionTo="/projects/new"
      />
    );
  }

  return (
    <div>
      <div className="mb-5 flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Your projects</h1>
        <Link to="/projects/new" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          New project
        </Link>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {projects.map((p) => (
          <ProjectCard key={p.id} project={p} />
        ))}
      </div>
    </div>
  );
}
