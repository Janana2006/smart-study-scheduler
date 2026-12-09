import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { EmptyState, ErrorMessage, Spinner } from '../components/Feedback';
import { inputClass } from '../components/Field';
import { ProjectShell } from '../components/ProjectShell';
import { ProjectTaskForm } from '../components/ProjectTaskForm';
import { ProjectTaskItem } from '../components/ProjectTaskItem';
import { useProject } from '../hooks/useProject';
import { useProjectActions } from '../hooks/useProjectActions';
import { useToast } from '../hooks/useToast';
import { projectTaskApi } from '../services/projectApi';
import type { ApiError } from '../types';
import type { ProjectTask, ProjectTaskInput } from '../types/project';

export default function ProjectTasksPage() {
  const { projectId } = useParams();
  const { project, setProject, loading, error, reload } = useProject(projectId);
  const actions = useProjectActions(setProject);
  const toast = useToast();
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [filters, setFilters] = useState({ status: '', priority: '' });

  const tasks = project?.tasks ?? [];
  const visible = useMemo(
    () => tasks.filter((t) => (!filters.status || t.status === filters.status) && (!filters.priority || t.priority === filters.priority)),
    [tasks, filters],
  );

  if (loading) return <Spinner label="Loading tasks…" />;
  if (error || !project) return <ErrorMessage message={error ?? 'Project not found.'} onRetry={reload} />;

  async function add(values: ProjectTaskInput) {
    await projectTaskApi.create(project!.id, values); // validation errors surface in the form
    await reload();
    toast.success('Task added.');
    setShowAdd(false);
  }

  async function edit(task: ProjectTask, values: ProjectTaskInput) {
    await projectTaskApi.update(task.id, values);
    await reload();
    toast.success('Task updated.');
    setEditingId(null);
  }

  async function remove(task: ProjectTask) {
    if (!window.confirm(`Delete "${task.title}"? Its planned sessions will be removed too.`)) return;
    try {
      await projectTaskApi.remove(task.id);
      await reload();
      toast.success('Task deleted.');
    } catch (e) {
      toast.error((e as ApiError).message);
    }
  }

  const done = tasks.filter((t) => t.status === 'Completed').length;
  const handlers = {
    maxDate: project.deadline,
    onComplete: actions.completeTask,
    onUncomplete: actions.uncompleteTask,
    onMiss: actions.missTask,
    onReschedule: actions.rescheduleTask,
    onDelete: remove,
  };

  return (
    <ProjectShell project={project}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          {done} of {tasks.length} tasks completed
        </p>
        <button onClick={() => setShowAdd((s) => !s)} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
          {showAdd ? 'Close form' : 'Add task'}
        </button>
      </div>

      {showAdd && (
        <div className="mb-5">
          <ProjectTaskForm submitLabel="Add task" maxDate={project.deadline} onSubmit={add} onCancel={() => setShowAdd(false)} />
        </div>
      )}

      {tasks.length > 0 && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <select aria-label="Filter by status" className={inputClass} value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">All statuses</option>
            {['Not started', 'In progress', 'Completed', 'Missed', 'Skipped'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select aria-label="Filter by priority" className={inputClass} value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value })}>
            <option value="">All priorities</option>
            <option>High</option>
            <option>Medium</option>
            <option>Low</option>
          </select>
        </div>
      )}

      {tasks.length === 0 ? (
        <EmptyState title="No tasks yet" message="Break your project into tasks (literature review, methodology, draft chapter…)." />
      ) : visible.length === 0 ? (
        <p className="text-sm text-slate-500">No tasks match these filters.</p>
      ) : (
        <ul className="space-y-3">
          {visible.map((task) =>
            editingId === task.id ? (
              <li key={task.id}>
                <ProjectTaskForm
                  initial={{ title: task.title, description: task.description, estimated_minutes: task.estimated_minutes, priority: task.priority, due_date: task.due_date }}
                  submitLabel="Save changes"
                  maxDate={project.deadline}
                  onSubmit={(v) => edit(task, v)}
                  onCancel={() => setEditingId(null)}
                />
              </li>
            ) : (
              <ProjectTaskItem key={task.id} task={task} busy={actions.busyKey === `task-${task.id}`} onEdit={(t) => setEditingId(t.id)} {...handlers} />
            ),
          )}
        </ul>
      )}
    </ProjectShell>
  );
}
