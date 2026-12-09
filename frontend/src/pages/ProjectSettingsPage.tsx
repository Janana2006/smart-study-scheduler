import { useNavigate, useParams } from 'react-router-dom';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { ProjectForm } from '../components/ProjectForm';
import { ProjectShell } from '../components/ProjectShell';
import { useProject } from '../hooks/useProject';
import { useToast } from '../hooks/useToast';
import { projectApi } from '../services/projectApi';
import type { ApiError } from '../types';
import type { ProjectInput } from '../types/project';

export default function ProjectSettingsPage() {
  const { projectId } = useParams();
  const { project, setProject, loading, error, reload } = useProject(projectId);
  const navigate = useNavigate();
  const toast = useToast();

  if (loading) return <Spinner label="Loading settings…" />;
  if (error || !project) return <ErrorMessage message={error ?? 'Project not found.'} onRetry={reload} />;

  async function save(values: ProjectInput) {
    setProject(await projectApi.update(project!.id, values));
    toast.success('Project settings saved. Regenerate the plan to apply new dates.');
  }

  async function remove() {
    if (!window.confirm(`Delete "${project!.name}" and all its tasks and sessions? This cannot be undone.`)) return;
    try {
      await projectApi.remove(project!.id);
      toast.success('Project deleted.');
      navigate('/projects', { replace: true });
    } catch (e) {
      toast.error((e as ApiError).message);
    }
  }

  return (
    <ProjectShell project={project}>
      <div className="max-w-2xl space-y-6">
        <ProjectForm
          submitLabel="Save settings"
          showStatus
          onSubmit={save}
          initial={{
            name: project.name,
            description: project.description,
            project_type: project.project_type,
            start_date: project.start_date,
            deadline: project.deadline,
            daily_target_hours: project.daily_target_hours,
            final_review_days: project.final_review_days,
            priority: project.priority,
            status: project.status,
          }}
        />
        <section className="rounded-2xl border border-red-200 bg-white p-5">
          <h2 className="font-semibold text-red-700">Danger zone</h2>
          <p className="mt-1 text-sm text-slate-600">Deleting a project removes its tasks, sessions and history.</p>
          <button onClick={remove} className="mt-3 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700">
            Delete project
          </button>
        </section>
      </div>
    </ProjectShell>
  );
}
