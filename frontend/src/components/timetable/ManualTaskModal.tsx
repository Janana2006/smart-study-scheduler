import { useEffect, useState } from 'react';
import { lessonApi } from '../../services/lessonApi';
import { projectTaskApi } from '../../services/projectApi';
import { timetableApi } from '../../services/timetableApi';
import type { ApiError, Exam, Lesson } from '../../types';
import type { SchedulingErrorData, Suggestion } from '../../types/calendar';
import type { Project, ProjectTask } from '../../types/project';
import type { EntryUpdateInput, ManualTaskInput, TimetableEntry } from '../../types/timetable';
import { fromMinutes, toMinutes } from '../../utils/time';
import { FreeSlotPicker } from '../calendar/FreeSlotPicker';
import { Modal } from '../calendar/Modal';
import { WORK_TYPES, TYPE_LABEL } from '../calendar/categories';

type Priority = 'Low' | 'Medium' | 'High';
type TaskType = NonNullable<ManualTaskInput['event_type']>;

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-300';
const label = 'block text-xs font-semibold text-slate-600';

/** First sensible start for a new task: the next quarter hour today, or 09:00 on another day (never inside the sleep window). */
function defaultTimes(date: string, today: string, nowMinutes: number): { start: string; end: string } {
  let start = date === today ? Math.ceil(nowMinutes / 15) * 15 : 9 * 60;
  if (start < 4 * 60) start = 4 * 60;
  start = Math.min(start, 22 * 60 + 45);
  return { start: fromMinutes(start), end: fromMinutes(Math.min(start + 60, 24 * 60 - 1)) };
}

interface Props {
  /** "create" adds a manual task; "edit" changes an existing manual task / event. */
  entry?: TimetableEntry;
  date: string;
  today: string;
  nowMinutes: number;
  exams: Pick<Exam, 'id' | 'name'>[];
  projects: Pick<Project, 'id' | 'name'>[];
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function ManualTaskModal({ entry, date, today, nowMinutes, exams, projects, onClose, onSaved }: Props) {
  const editing = Boolean(entry);
  const initial = entry ? { start: entry.start_time, end: entry.end_time === '00:00' ? '23:59' : entry.end_time } : defaultTimes(date, today, nowMinutes);

  const [title, setTitle] = useState(entry?.title ?? '');
  const [type, setType] = useState<TaskType>((entry?.event_type as TaskType) ?? 'self_study');
  const [day, setDay] = useState(entry?.date ?? date);
  const [auto, setAuto] = useState(false);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [minutes, setMinutes] = useState(60);
  const [priority, setPriority] = useState<Priority>((entry?.priority as Priority) ?? 'Medium');
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const [related, setRelated] = useState<'none' | 'exam' | 'project'>('none');
  const [relatedId, setRelatedId] = useState<number | ''>('');
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [linkId, setLinkId] = useState<number | ''>('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [confirm, setConfirm] = useState<{ label: string; flag: 'confirm_overload' | 'confirmed' } | null>(null);

  // lessons of the chosen exam / tasks of the chosen project (real records, loaded from the API)
  useEffect(() => {
    setLinkId('');
    setLessons([]);
    setTasks([]);
    if (relatedId === '') return;
    let cancelled = false;
    if (related === 'exam') lessonApi.list(relatedId).then((l) => !cancelled && setLessons(l.filter((x) => x.status !== 'Completed'))).catch(() => undefined);
    if (related === 'project') projectTaskApi.list(relatedId).then((t) => !cancelled && setTasks(t.filter((x) => x.status !== 'Completed'))).catch(() => undefined);
    return () => { cancelled = true; };
  }, [related, relatedId]);

  async function save(flags: Partial<Pick<EntryUpdateInput, 'confirm_overload' | 'confirmed'>> = {}) {
    setError(null);
    setSuggestions([]);
    setConfirm(null);

    if (!title.trim()) return setError('Give the task a title.');
    if (!auto && toMinutes(end) <= toMinutes(start)) return setError('The end time must be after the start time.');

    setBusy(true);
    try {
      if (entry) {
        const timeChanged = day !== entry.date || start !== entry.start_time || end !== initial.end;
        const body: EntryUpdateInput = {
          title: title.trim(), priority, notes: notes || null, ...(timeChanged ? { date: day, start_time: start, end_time: end } : {}), ...flags,
        };
        const r = await timetableApi.update(entry.id, body);
        onSaved(r.message);
      } else {
        const body: ManualTaskInput = {
          title: title.trim(), date: day, event_type: related === 'project' && type === 'study' ? 'project_work' : type, priority, notes: notes || null,
          ...(auto ? { estimated_minutes: minutes } : { start_time: start, end_time: end }),
          ...(related === 'exam' && relatedId !== '' ? { source_type: 'exam' as const, source_id: relatedId, lesson_id: linkId === '' ? null : linkId } : {}),
          ...(related === 'project' && relatedId !== '' ? { source_type: 'project' as const, source_id: relatedId, project_task_id: linkId === '' ? null : linkId } : {}),
          ...(flags.confirm_overload ? { confirm_overload: true } : {}),
        };
        const r = await timetableApi.createManual(body);
        onSaved(r.message);
      }
    } catch (e) {
      const err = e as ApiError;
      const data = err.data as SchedulingErrorData | undefined;
      setError(err.errors?.start_time?.[0] ?? err.errors?.end_time?.[0] ?? err.message);
      setSuggestions(data?.suggestions ?? []);
      if (data?.code === 'overload_confirmation_required') setConfirm({ label: 'Add anyway', flag: 'confirm_overload' });
      if (data?.code === 'fixed_move_confirmation_required') setConfirm({ label: 'Move anyway', flag: 'confirmed' });
    } finally {
      setBusy(false);
    }
  }

  const fixed = entry ? entry.is_fixed || !entry.is_work : false;

  return (
    <Modal title={editing ? 'Edit task' : 'Add a task'} onClose={onClose} wide>
      <div data-testid="manual-task-form" className="space-y-3">
        <div>
          <label className={label} htmlFor="mt-title">Title</label>
          <input id="mt-title" className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Practice SQL joins" autoFocus />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {!editing && (
            <div>
              <label className={label} htmlFor="mt-type">Type</label>
              <select id="mt-type" className={input} value={type} onChange={(e) => setType(e.target.value as TaskType)}>
                {WORK_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className={label} htmlFor="mt-priority">Priority</label>
            <select id="mt-priority" className={input} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              {['Low', 'Medium', 'High'].map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="mt-date">Date</label>
            <input id="mt-date" type="date" className={input} min={today} value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          {!auto && (
            <>
              <div>
                <label className={label} htmlFor="mt-start">Start</label>
                <input id="mt-start" type="time" className={input} value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div>
                <label className={label} htmlFor="mt-end">End</label>
                <input id="mt-end" type="time" className={input} value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
            </>
          )}
          {auto && (
            <div className="sm:col-span-2">
              <label className={label} htmlFor="mt-minutes">Duration (minutes)</label>
              <input id="mt-minutes" type="number" min={5} max={720} className={input} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
            </div>
          )}
        </div>

        {!editing && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Let the system find the next free slot
          </label>
        )}

        {!editing && (
          <fieldset className="rounded-xl border border-slate-200 p-3">
            <legend className="px-1 text-xs font-semibold text-slate-600">Count towards progress (optional)</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <select aria-label="Related to" className={input} value={related} onChange={(e) => { setRelated(e.target.value as typeof related); setRelatedId(''); }}>
                <option value="none">Not linked</option>
                <option value="exam">An exam</option>
                <option value="project">A project</option>
              </select>
              {related !== 'none' && (
                <select aria-label={related === 'exam' ? 'Exam' : 'Project'} className={input} value={relatedId} onChange={(e) => setRelatedId(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Choose…</option>
                  {(related === 'exam' ? exams : projects).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              )}
              {related === 'exam' && relatedId !== '' && (
                <select aria-label="Lesson" className={input} value={linkId} onChange={(e) => setLinkId(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Any lesson</option>
                  {lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                </select>
              )}
              {related === 'project' && relatedId !== '' && (
                <select aria-label="Project task" className={input} value={linkId} onChange={(e) => setLinkId(e.target.value ? Number(e.target.value) : '')}>
                  <option value="">Any task</option>
                  {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">When you complete a linked task, that lesson / project task and its progress are updated.</p>
          </fieldset>
        )}

        <div>
          <label className={label} htmlFor="mt-notes">Notes</label>
          <textarea id="mt-notes" rows={2} className={input} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        {fixed && editing && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">This is a fixed event. Changing its time asks you to confirm anything it affects.</p>}

        {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-800">{error}</p>}
        {suggestions.length > 0 && (
          <FreeSlotPicker slots={suggestions} onPick={(s) => { setDay(s.date); setStart(s.start_time); setEnd(s.end_time === '24:00' ? '23:59' : s.end_time); setAuto(false); setSuggestions([]); setError(null); }} />
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
          {confirm && (
            <button type="button" disabled={busy} onClick={() => save(confirm.flag === 'confirmed' ? { confirmed: true } : { confirm_overload: true })} className="rounded-xl border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100">{confirm.label}</button>
          )}
          <button type="button" disabled={busy} onClick={() => save()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
            {busy ? 'Saving…' : editing ? 'Save changes' : 'Add task'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
