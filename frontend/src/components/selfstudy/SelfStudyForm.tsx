import { useEffect, useState } from 'react';
import { lessonApi } from '../../services/lessonApi';
import { projectTaskApi } from '../../services/projectApi';
import { selfStudyApi } from '../../services/selfStudyApi';
import type { ApiError, Exam, Lesson } from '../../types';
import type { ConflictRow, SchedulingErrorData, Suggestion } from '../../types/calendar';
import type { Project, ProjectTask } from '../../types/project';
import { SELF_STUDY_CATEGORIES, type SelfStudyCategory, type SelfStudyInput, type SelfStudyPriority, type SelfStudyTask } from '../../types/selfStudy';
import { formatHM, fromMinutes, toMinutes, type ClockFormat } from '../../utils/time';
import { FreeSlotPicker } from '../calendar/FreeSlotPicker';
import { Modal } from '../calendar/Modal';

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-300 disabled:bg-slate-50 disabled:text-slate-400';
const label = 'block text-xs font-semibold text-slate-600';

interface Props {
  /** Present when editing an existing task. */
  task?: SelfStudyTask;
  date: string;
  today: string;
  nowMinutes: number;
  format: ClockFormat;
  exams: Pick<Exam, 'id' | 'name'>[];
  projects: Pick<Project, 'id' | 'name'>[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

/** Add / edit a self-study task. Nothing here needs an exam or a project. */
export function SelfStudyForm({ task, date, today, nowMinutes, format, exams, projects, onClose, onSaved }: Props) {
  const editing = Boolean(task);
  const suggestedStart = (() => {
    const s = Math.min(Math.max(date === today ? Math.ceil(nowMinutes / 15) * 15 : 9 * 60, 4 * 60), 22 * 60);
    return fromMinutes(s);
  })();

  const [title, setTitle] = useState(task?.title ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [category, setCategory] = useState<SelfStudyCategory>(task?.study_category ?? 'General learning');
  const [priority, setPriority] = useState<SelfStudyPriority>(task?.priority ?? 'Medium');
  const [day, setDay] = useState(task?.date ?? date);
  const [start, setStart] = useState(task ? task.start_time : suggestedStart);
  const [end, setEnd] = useState(task ? (task.end_time === '00:00' ? '23:59' : task.end_time) : '');
  const [minutes, setMinutes] = useState(task?.estimated_minutes ?? 60);
  const [fixed, setFixed] = useState(task?.is_fixed ?? false);
  const [auto, setAuto] = useState(false);
  const [examId, setExamId] = useState<number | ''>(task?.exam?.id ?? '');
  const [lessonId, setLessonId] = useState<number | ''>(task?.lesson?.id ?? '');
  const [projectId, setProjectId] = useState<number | ''>(task?.project?.id ?? '');
  const [taskId, setTaskId] = useState<number | ''>(task?.project_task?.id ?? '');
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [tasks, setTasks] = useState<ProjectTask[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<ConflictRow[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [confirm, setConfirm] = useState<{ label: string; flags: SelfStudyInput } | null>(null);

  const locked = task?.status === 'Completed'; // the link of a completed task is fixed: uncomplete it first

  // lessons of the chosen exam and tasks of the chosen project: real records from the API
  useEffect(() => {
    setLessons([]);
    if (examId === '') return;
    let cancelled = false;
    lessonApi.list(examId).then((l) => !cancelled && setLessons(l.filter((x) => x.status !== 'Completed' || x.id === task?.lesson?.id))).catch(() => undefined);
    return () => { cancelled = true; };
  }, [examId, task?.lesson?.id]);

  useEffect(() => {
    setTasks([]);
    if (projectId === '') return;
    let cancelled = false;
    projectTaskApi.list(projectId).then((t) => !cancelled && setTasks(t.filter((x) => x.status !== 'Completed' || x.id === task?.project_task?.id))).catch(() => undefined);
    return () => { cancelled = true; };
  }, [projectId, task?.project_task?.id]);

  // with both a start and an end the duration is simply the difference
  useEffect(() => {
    if (!auto && start && end && toMinutes(end) > toMinutes(start)) setMinutes(toMinutes(end) - toMinutes(start));
  }, [start, end, auto]);

  const clear = () => { setError(null); setConflicts([]); setSuggestions([]); setConfirm(null); };

  async function save(flags: SelfStudyInput = {}) {
    clear();
    if (!title.trim()) return setError('Give the task a title.');
    if (!day) return setError('Choose a planned date.');
    if (!Number.isFinite(minutes) || minutes < 5) return setError('The duration must be at least 5 minutes.');
    if (start && end && !auto && toMinutes(end) <= toMinutes(start)) return setError('The end time must be after the start time.');
    if (start && toMinutes(start) < 4 * 60 && !auto) return setError('Sleep time (00:00–04:00) is protected. Choose a time from 04:00.');

    setBusy(true);
    try {
      if (task) {
        const timeChanged = day !== task.date || start !== task.start_time || (end && end !== (task.end_time === '00:00' ? '23:59' : task.end_time)) || (!end && minutes !== task.estimated_minutes);
        const linkChanged = (examId || null) !== (task.exam?.id ?? null) || (lessonId || null) !== (task.lesson?.id ?? null)
          || (projectId || null) !== (task.project?.id ?? null) || (taskId || null) !== (task.project_task?.id ?? null);
        const body: SelfStudyInput = {
          title: title.trim(), notes: notes || null, category, priority, is_fixed: fixed,
          ...(timeChanged ? { date: day, start_time: start, ...(end ? { end_time: end } : { estimated_minutes: minutes }) } : {}),
          ...(linkChanged ? { exam_id: examId || null, lesson_id: lessonId || null, project_id: projectId || null, project_task_id: taskId || null } : {}),
          ...flags,
        };
        const r = await selfStudyApi.update(task.id, body);
        onSaved(r.message);
      } else {
        const body: SelfStudyInput = {
          title: title.trim(), notes: notes || null, category, priority, date: day, estimated_minutes: minutes, is_fixed: fixed, auto_schedule: auto,
          ...(start ? { start_time: start } : {}),
          ...(!auto && end ? { end_time: end } : {}),
          ...(examId !== '' ? { exam_id: examId } : {}),
          ...(lessonId !== '' ? { lesson_id: lessonId } : {}),
          ...(projectId !== '' ? { project_id: projectId } : {}),
          ...(taskId !== '' ? { project_task_id: taskId } : {}),
          ...flags,
        };
        const r = await selfStudyApi.create(body);
        onSaved(r.message);
      }
    } catch (e) {
      const err = e as ApiError;
      const data = err.data as SchedulingErrorData | undefined;
      setError(err.errors?.estimated_minutes?.[0] ?? err.errors?.end_time?.[0] ?? err.errors?.start_time?.[0] ?? err.errors?.lesson_id?.[0] ?? err.errors?.exam_id?.[0] ?? err.message);
      setConflicts(Array.isArray(data?.conflicts) ? data.conflicts : []);
      setSuggestions(data?.suggestions ?? []);
      if (data?.code === 'overload_confirmation_required') setConfirm({ label: editing ? 'Save anyway' : 'Add anyway', flags: { confirm_overload: true } });
      if (data?.code === 'fixed_move_confirmation_required' || data?.code === 'locked_confirmation_required') setConfirm({ label: 'Move anyway', flags: { confirm_locked: true, confirmed: true } });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={editing ? 'Edit self-study task' : 'Add self-study task'} onClose={onClose} wide>
      <div data-testid="self-study-form" className="space-y-3">
        <div>
          <label className={label} htmlFor="ss-title">Title</label>
          <input id="ss-title" className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Read chapter 4 of Clean Code" autoFocus />
        </div>
        <div>
          <label className={label} htmlFor="ss-notes">Description or notes</label>
          <textarea id="ss-notes" rows={2} className={input} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="ss-category">Category</label>
            <select id="ss-category" className={input} value={category} onChange={(e) => setCategory(e.target.value as SelfStudyCategory)}>
              {SELF_STUDY_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="ss-priority">Priority</label>
            <select id="ss-priority" className={input} value={priority} onChange={(e) => setPriority(e.target.value as SelfStudyPriority)}>
              {['Low', 'Medium', 'High'].map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="ss-fixed">Fixed or flexible</label>
            <select id="ss-fixed" className={input} value={fixed ? 'fixed' : 'flexible'} onChange={(e) => setFixed(e.target.value === 'fixed')}>
              <option value="flexible">Flexible (can be moved)</option>
              <option value="fixed">Fixed (stays where it is)</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div>
            <label className={label} htmlFor="ss-date">Planned date</label>
            <input id="ss-date" type="date" className={input} min={today} value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="ss-start">Start time (optional)</label>
            <input id="ss-start" type="time" className={input} value={start} onChange={(e) => setStart(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="ss-end">End time (optional)</label>
            <input id="ss-end" type="time" className={input} value={end} disabled={auto} onChange={(e) => setEnd(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="ss-minutes">Duration (minutes)</label>
            <input id="ss-minutes" type="number" min={5} max={720} className={input} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          </div>
        </div>

        {!editing && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Automatically find the next free slot
            <span className="text-xs text-slate-500">(from the date, and the start time if you gave one)</span>
          </label>
        )}

        <fieldset className="rounded-xl border border-slate-200 p-3" disabled={locked}>
          <legend className="px-1 text-xs font-semibold text-slate-600">Count towards progress (optional)</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <select aria-label="Related exam" className={input} disabled={projectId !== '' || locked} value={examId}
              onChange={(e) => { setExamId(e.target.value ? Number(e.target.value) : ''); setLessonId(''); }}>
              <option value="">No related exam</option>
              {exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <select aria-label="Related exam lesson" className={input} disabled={examId === '' || locked} value={lessonId} onChange={(e) => setLessonId(e.target.value ? Number(e.target.value) : '')}>
              <option value="">{examId === '' ? 'Choose an exam first' : 'No lesson'}</option>
              {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
            </select>
            <select aria-label="Related project" className={input} disabled={examId !== '' || locked} value={projectId}
              onChange={(e) => { setProjectId(e.target.value ? Number(e.target.value) : ''); setTaskId(''); }}>
              <option value="">No related project</option>
              {projects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <select aria-label="Related project task" className={input} disabled={projectId === '' || locked} value={taskId} onChange={(e) => setTaskId(e.target.value ? Number(e.target.value) : '')}>
              <option value="">{projectId === '' ? 'Choose a project first' : 'No task'}</option>
              {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {locked ? 'Mark the task as not completed to change what it is linked to. ' : ''}
            Only a lesson or project task you pick here gets this time when you complete the task. Without a link it only counts in Self Study.
          </p>
        </fieldset>

        {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</p>}
        {conflicts.length > 0 && (
          <div data-testid="conflict-warning" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <p className="font-semibold">Conflicts with</p>
            <ul className="mt-1 list-disc pl-5">
              {conflicts.map((c) => <li key={`${c.source}-${c.id}`}>{c.title} · {formatHM(c.start_time, format)}–{formatHM(c.end_time === '00:00' ? '24:00' : c.end_time, format)}</li>)}
            </ul>
          </div>
        )}
        {suggestions.length > 0 && (
          <FreeSlotPicker title="Free slots you can use instead" slots={suggestions}
            onPick={(s) => { setDay(s.date); setStart(s.start_time); setEnd(s.end_time === '24:00' ? '23:59' : s.end_time); setAuto(false); clear(); }} />
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
          {confirm && <button type="button" disabled={busy} onClick={() => save(confirm.flags)} className="rounded-xl border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100">{confirm.label}</button>}
          <button type="button" disabled={busy} onClick={() => save()} className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Save task'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
