import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { ProjectProgressCard } from '../components/ProjectProgressCard';
import { ProjectSessionItem } from '../components/ProjectSessionItem';
import { ProjectShell } from '../components/ProjectShell';
import { ProjectTaskItem } from '../components/ProjectTaskItem';
import { useProject } from '../hooks/useProject';
import { useProjectActions } from '../hooks/useProjectActions';
import { useToast } from '../hooks/useToast';
import { projectApi, projectSessionApi } from '../services/projectApi';
import type { ApiError } from '../types';
import type { ProjectSession } from '../types/project';
import { formatMinutes } from '../utils/format';

export default function ProjectOverviewPage() {
  const { projectId } = useParams();
  const { project, setProject, loading, error, reload } = useProject(projectId);
  const actions = useProjectActions(setProject);
  const toast = useToast();
  const [today, setToday] = useState<ProjectSession[]>([]);
  const [generating, setGenerating] = useState(false);

  // Today's sessions come from GET /projects/{id}/today and refresh whenever project data changes.
  useEffect(() => {
    if (!projectId || !project) return;
    projectSessionApi.today(projectId).then((r) => setToday(r.sessions)).catch(() => setToday([]));
  }, [projectId, project]);

  async function generate() {
    if (!projectId) return;
    setGenerating(true);
    try {
      const { plan, project: fresh } = await projectApi.generatePlan(projectId);
      setProject(fresh);
      if (plan.overload_warning) toast.error(plan.overload_message ?? 'The plan is overloaded.');
      else toast.success(`Project plan ready: ${plan.sessions_created} sessions (${formatMinutes(plan.total_planned_minutes)}).`);
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setGenerating(false);
    }
  }

  if (loading) return <Spinner label="Loading project…" />;
  if (error || !project) return <ErrorMessage message={error ?? 'Project not found.'} onRetry={reload} />;

  const hasPlan = (project.sessions?.length ?? 0) > 0;
  const taskHandlers = {
    maxDate: project.deadline,
    onComplete: actions.completeTask,
    onUncomplete: actions.uncompleteTask,
    onMiss: actions.missTask,
    onReschedule: actions.rescheduleTask,
  };

  return (
    <ProjectShell project={project}>
      <div className="space-y-6">
        <ProjectProgressCard progress={project.progress} />

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={generate}
            disabled={generating || project.progress.total_tasks === 0}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {generating ? 'Generating…' : hasPlan ? 'Regenerate Project Plan' : 'Generate Project Plan'}
          </button>
          {project.progress.total_tasks === 0 && (
            <span className="text-sm text-slate-500">
              <Link to={`/projects/${project.id}/tasks`} className="text-blue-700 hover:underline">
                Add tasks
              </Link>{' '}
              first.
            </span>
          )}
        </div>

        <section>
          <h2 className="mb-2 text-lg font-semibold text-slate-900">Today’s project sessions</h2>
          {today.length === 0 ? (
            <EmptyState title="Nothing scheduled for today" message={hasPlan ? 'No project sessions today.' : 'Generate a project plan to schedule sessions.'} />
          ) : (
            <ul className="space-y-2">
              {today.map((s) => (
                <ProjectSessionItem key={s.id} session={s} busy={actions.busyKey === `session-${s.id}`} onComplete={actions.completeSession} onUncomplete={actions.uncompleteSession} />
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold text-slate-900">Overdue tasks</h2>
          {project.overdue_tasks.length === 0 ? (
            <p className="text-sm text-slate-500">No overdue tasks.</p>
          ) : (
            <ul className="space-y-3">
              {project.overdue_tasks.map((t) => (
                <ProjectTaskItem key={t.id} task={t} busy={actions.busyKey === `task-${t.id}`} {...taskHandlers} />
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-lg font-semibold text-slate-900">Missed tasks</h2>
          {project.missed_tasks.length === 0 ? (
            <p className="text-sm text-slate-500">No missed tasks.</p>
          ) : (
            <ul className="space-y-3">
              {project.missed_tasks.map((t) => (
                <ProjectTaskItem key={t.id} task={t} busy={actions.busyKey === `task-${t.id}`} {...taskHandlers} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </ProjectShell>
  );
}
