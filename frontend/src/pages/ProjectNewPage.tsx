import { useNavigate } from 'react-router-dom';
import { ProjectForm } from '../components/ProjectForm';
import { useToast } from '../hooks/useToast';
import { projectApi } from '../services/projectApi';
import type { ProjectInput } from '../types/project';

export default function ProjectNewPage() {
  const navigate = useNavigate();
  const toast = useToast();

  async function handleSubmit(values: ProjectInput) {
    const project = await projectApi.create(values);
    toast.success('Project created. Add your tasks next.');
    navigate(`/projects/${project.id}/tasks`);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-2xl font-bold text-slate-900">New project</h1>
      <ProjectForm submitLabel="Create project" onSubmit={handleSubmit} />
    </div>
  );
}
