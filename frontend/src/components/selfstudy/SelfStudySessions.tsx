import { useState } from 'react';
import { Modal } from '../calendar/Modal';
import { useToast } from '../../hooks/useToast';
import { selfStudyApi } from '../../services/selfStudyApi';
import type { ApiError, Exam } from '../../types';
import type { Project } from '../../types/project';
import type { SelfStudyActionResult, SelfStudyTask } from '../../types/selfStudy';
import type { ClockFormat } from '../../utils/time';
import { SelfStudyCard, type SelfStudyHandlers } from './SelfStudyCard';
import { SelfStudyForm } from './SelfStudyForm';
import { SelfStudyRescheduleModal } from './SelfStudyRescheduleModal';

interface Props {
  tasks: SelfStudyTask[];
  /** Reload the data after something changed. */
  onChanged: () => Promise<unknown> | void;
  today: string;
  nowMinutes: number;
  format: ClockFormat;
  exams: Pick<Exam, 'id' | 'name'>[];
  projects: Pick<Project, 'id' | 'name'>[];
}

/** A grid of self-study session cards with every action (complete, uncomplete, missed, reschedule, edit, delete). */
export function SelfStudySessions({ tasks, onChanged, today, nowMinutes, format, exams, projects }: Props) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editing, setEditing] = useState<SelfStudyTask | null>(null);
  const [rescheduling, setRescheduling] = useState<SelfStudyTask | null>(null);
  const [missing, setMissing] = useState<SelfStudyTask | null>(null);
  const [deleting, setDeleting] = useState<SelfStudyTask | null>(null);

  const describe = (r: SelfStudyActionResult) => (r.progress ? `${r.message} ${r.progress.name}: ${r.progress.actual_progress}% done.` : r.message);

  async function run(task: SelfStudyTask, fn: () => Promise<SelfStudyActionResult>) {
    setBusyId(task.id);
    try {
      toast.success(describe(await fn()));
      await onChanged();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete(task: SelfStudyTask) {
    setDeleting(null);
    setBusyId(task.id);
    try {
      await selfStudyApi.remove(task.id);
      toast.success('Task deleted.');
      await onChanged();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusyId(null);
    }
  }

  const handlers: SelfStudyHandlers = {
    onComplete: (t) => run(t, () => selfStudyApi.complete(t.id)),
    onUncomplete: (t) => run(t, () => selfStudyApi.uncomplete(t.id)),
    onMiss: setMissing,
    onReschedule: setRescheduling,
    onEdit: setEditing,
    onDelete: setDeleting,
  };

  const saved = (close: () => void) => (message: string) => { close(); toast.success(message); onChanged(); };

  return (
    <>
      <div className="grid gap-3 lg:grid-cols-2" aria-label="Self-study sessions">
        {tasks.map((t) => <SelfStudyCard key={t.id} task={t} format={format} busy={busyId === t.id} handlers={handlers} />)}
      </div>

      {editing && (
        <SelfStudyForm task={editing} date={editing.date} today={today} nowMinutes={nowMinutes} format={format} exams={exams} projects={projects}
          onClose={() => setEditing(null)} onSaved={saved(() => setEditing(null))} />
      )}
      {rescheduling && (
        <SelfStudyRescheduleModal task={rescheduling} today={today} nowMinutes={nowMinutes} onClose={() => setRescheduling(null)} onSaved={saved(() => setRescheduling(null))} />
      )}
      {missing && (
        <Modal title="Mark as missed" onClose={() => setMissing(null)}>
          <div className="space-y-3 text-sm">
            <p className="text-slate-700">“{missing.title}” will be marked as missed.{!missing.is_fixed && ' You can also move it to the next free slot.'}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button onClick={() => setMissing(null)} className="rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button onClick={() => { const t = missing; setMissing(null); run(t, () => selfStudyApi.miss(t.id, false)); }} className="rounded-xl border border-red-300 px-4 py-2 font-semibold text-red-700 hover:bg-red-50">Mark as missed</button>
              {!missing.is_fixed && (
                <button onClick={() => { const t = missing; setMissing(null); run(t, () => selfStudyApi.miss(t.id, true)); }} className="rounded-xl bg-teal-600 px-4 py-2 font-semibold text-white hover:bg-teal-700">Missed &amp; move to next free slot</button>
              )}
            </div>
          </div>
        </Modal>
      )}
      {deleting && (
        <Modal title="Delete task" onClose={() => setDeleting(null)}>
          <div className="space-y-3 text-sm">
            <p className="text-slate-700">Delete “{deleting.title}”? It is removed from the Timetable and the Calendar as well.{deleting.status === 'Completed' && deleting.linked && ' The progress it added is taken back.'}</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleting(null)} className="rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button onClick={() => confirmDelete(deleting)} className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700">Delete</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
