import { useNavigate } from 'react-router-dom';
import { ExamForm } from '../components/ExamForm';
import { useToast } from '../hooks/useToast';
import { examApi } from '../services';
import type { ExamInput } from '../types';

export default function ExamNewPage() {
  const navigate = useNavigate();
  const toast = useToast();

  async function handleSubmit(values: ExamInput) {
    const exam = await examApi.create(values);
    toast.success('Exam created. Add your lessons next.');
    navigate(`/exams/${exam.id}/lessons`);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-4 text-2xl font-bold text-slate-900">New exam</h1>
      <ExamForm submitLabel="Create exam" onSubmit={handleSubmit} />
    </div>
  );
}
