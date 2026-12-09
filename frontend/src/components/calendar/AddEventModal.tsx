import { useState } from 'react';
import { calendarApi } from '../../services';
import type { ApiError, Exam, Priority } from '../../types';
import type { Project } from '../../types/project';
import type {
  Conflicts, EventFormType, EventInput, EventResult, SchedulingErrorData, Suggestion,
} from '../../types/calendar';
import { Field } from '../Field';
import { ConflictResolutionModal } from './ConflictResolutionModal';
import { ConflictWarningModal } from './ConflictWarningModal';
import { FIXED_TYPES, TYPE_LABEL, WORK_TYPES } from './categories';
import { FreeSlotPicker } from './FreeSlotPicker';
import { Modal } from './Modal';

export type EventModalMode = 'fixed' | 'lecture' | 'work';

interface Props {
  mode: EventModalMode;
  initialType?: EventFormType;
  date: string;
  startTime?: string;
  endTime?: string;
  exams?: Pick<Exam, 'id' | 'name'>[];
  projects?: Pick<Project, 'id' | 'name'>[];
  onClose: () => void;
  onSaved: (result: EventResult) => void;
}

const TITLES: Record<EventModalMode, string> = { fixed: 'Add fixed event', lecture: 'Add lecture', work: 'Add work task' };
const input = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';

/** Adds a fixed event, a lecture, or a work task. Conflicts are shown before anything is saved. */
export function AddEventModal({ mode, initialType, date, startTime, endTime, exams = [], projects = [], onClose, onSaved }: Props) {
  const types: EventFormType[] = (mode === 'work' ? WORK_TYPES : mode === 'lecture' ? ['lecture'] : FIXED_TYPES) as EventFormType[];
  const [type, setType] = useState<EventFormType>(initialType && types.includes(initialType) ? initialType : types[0]);
  const [title, setTitle] = useState(mode === 'lecture' ? 'Lecture' : '');
  const [day, setDay] = useState(date);
  const [start, setStart] = useState(startTime ?? (mode === 'lecture' ? '19:00' : '09:00'));
  const [end, setEnd] = useState(endTime ?? (mode === 'lecture' ? '21:00' : '10:00'));
  const [minutes, setMinutes] = useState(60);
  const [priority, setPriority] = useState<Priority>('Medium');
  const [due, setDue] = useState('');
  const [source, setSource] = useState('');
  const [fixed, setFixed] = useState(false);
  const [auto, setAuto] = useState(mode === 'work' && !startTime);
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [conflicts, setConflicts] = useState<Conflicts | null>(null);
  const [overload, setOverload] = useState<SchedulingErrorData | null>(null);

  const isWork = mode === 'work';
  const alwaysFixed = !isWork; // lecture, dentist, job, meeting, unavailable are marked fixed automatically
  const isFixed = alwaysFixed || fixed;

  function payload(extra: Partial<EventInput> = {}): EventInput {
    const [kind, id] = source.split(':');
    const base: EventInput = {
      title: title.trim(), event_type: type, priority, notes: notes || null, due_date: due || null,
      source_type: kind ? (kind as 'exam' | 'project') : null, source_id: id ? Number(id) : null,
      is_fixed: isFixed,
    };
    if (isWork && auto && !isFixed) {
      return { ...base, estimated_minutes: minutes, auto_schedule: true, start_at: `${day} 00:00`, ...extra };
    }
    return { ...base, start_at: `${day} ${start}`, end_at: `${day} ${end}`, estimated_minutes: isWork ? minutes : null, ...extra };
  }

  async function submit(extra: Partial<EventInput> = {}) {
    setBusy(true);
    setError(null);
    setSuggestions([]);
    try {
      if (isFixed && !extra.conflict_action) {
        // show every conflict before saving
        const dry = await calendarApi.createEvent(payload({ dry_run: true }));
        const c = dry.conflicts;
        if (c && (c.movable.length > 0 || c.blocked.length > 0)) {
          setConflicts(c);
          return;
        }
      }
      const result = await calendarApi.createEvent(payload(extra));
      onSaved(result);
    } catch (e) {
      const err = e as ApiError;
      const data = (err.data ?? {}) as SchedulingErrorData;
      if (data.code === 'conflicts_found' && data.conflicts && 'movable' in data.conflicts) {
        setConflicts(data.conflicts);
      } else if (data.code === 'overload_confirmation_required') {
        setOverload(data);
      } else {
        setError(err.message ?? 'Could not save the event.');
        setSuggestions(data.suggestions ?? []);
      }
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!title.trim()) return setError('Add a title.');
    if (!(isWork && auto && !isFixed) && end <= start) return setError('The end time must be after the start time.');
    void submit();
  }

  async function onConflictChoice(action: 'move' | 'keep' | 'cancel') {
    setConflicts(null);
    if (action === 'cancel') {
      onClose(); // nothing was saved, the old schedule is untouched
      return;
    }
    await submit({ conflict_action: action });
  }

  function pickSlot(s: Suggestion) {
    setAuto(false);
    setDay(s.date);
    setStart(s.start_time);
    setEnd(s.end_time);
    setSuggestions([]);
    setError(null);
  }

  return (
    <>
      <Modal title={TITLES[mode]} onClose={onClose}>
        <form onSubmit={onSubmit} className="space-y-3" noValidate>
          <Field label="Title">
            <input id="ev-title" className={input} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>

          {mode !== 'lecture' && (
            <Field label="Type">
              <select id="ev-type" className={input} value={type} onChange={(e) => setType(e.target.value as EventFormType)}>
                {types.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
            </Field>
          )}

          {isWork && (
            <>
              <fieldset className="flex flex-wrap gap-4 text-sm">
                <legend className="sr-only">Scheduling</legend>
                <label className="inline-flex items-center gap-2">
                  <input type="radio" name="sched" checked={auto} onChange={() => setAuto(true)} disabled={fixed} /> Find a free slot for me
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="radio" name="sched" checked={!auto} onChange={() => setAuto(false)} /> I will pick the time
                </label>
              </fieldset>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Estimated duration (minutes)">
                  <input id="ev-min" type="number" min={5} step={5} className={input} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
                </Field>
                <Field label="Priority">
                  <select id="ev-prio" className={input} value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                    <option>Low</option><option>Medium</option><option>High</option>
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Due date (optional)">
                  <input id="ev-due" type="date" className={input} value={due} onChange={(e) => setDue(e.target.value)} />
                </Field>
                <Field label="Exam or project (optional)">
                  <select id="ev-source" className={input} value={source} onChange={(e) => setSource(e.target.value)}>
                    <option value="">None</option>
                    {exams.map((x) => <option key={`e${x.id}`} value={`exam:${x.id}`}>Exam: {x.name}</option>)}
                    {projects.map((x) => <option key={`p${x.id}`} value={`project:${x.id}`}>Project: {x.name}</option>)}
                  </select>
                </Field>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={fixed} onChange={(e) => { setFixed(e.target.checked); if (e.target.checked) setAuto(false); }} />
                Must be fixed at the selected date and time
              </label>
            </>
          )}

          {alwaysFixed && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked disabled readOnly /> This is a fixed event (it can never be moved automatically)
            </label>
          )}

          <div className="grid grid-cols-3 gap-3">
            <Field label={isWork && auto ? 'Start looking from' : 'Date'}>
              <input id="ev-date" type="date" className={input} value={day} onChange={(e) => setDay(e.target.value)} />
            </Field>
            {!(isWork && auto) && (
              <>
                <Field label="Start"><input id="ev-start" type="time" className={input} value={start} onChange={(e) => setStart(e.target.value)} /></Field>
                <Field label="End"><input id="ev-end" type="time" className={input} value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
              </>
            )}
          </div>

          <Field label="Notes (optional)">
            <textarea id="ev-notes" rows={2} className={input} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm font-medium text-red-800">{error}</p>}
          {suggestions.length > 0 && <FreeSlotPicker slots={suggestions} onPick={pickSlot} title="Suggested free slots" />}
          {error && isWork && !auto && (
            <button type="button" onClick={() => { setAuto(true); setError(null); setSuggestions([]); }} className="text-sm font-medium text-blue-700 underline">
              Let the system find the next available slot
            </button>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
            <button type="submit" disabled={busy} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {conflicts && <ConflictResolutionModal conflicts={conflicts} busy={busy} onChoose={onConflictChoice} />}
      {overload && (
        <ConflictWarningModal
          title="This day would be overloaded"
          message="Adding this work makes the day overloaded. Add it anyway?"
          workload={overload.workload}
          confirmLabel="Add anyway"
          onCancel={() => setOverload(null)}
          onConfirm={() => { setOverload(null); void submit({ confirm_overload: true }); }}
        />
      )}
    </>
  );
}

export const AddFixedEventModal = (p: Omit<Props, 'mode'>) => <AddEventModal {...p} mode="fixed" />;
export const LectureForm = (p: Omit<Props, 'mode'>) => <AddEventModal {...p} mode="lecture" initialType="lecture" />;
