import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DailyWorkloadSummary } from '../components/calendar/DailyWorkloadSummary';
import { Modal } from '../components/calendar/Modal';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { ManualTaskModal } from '../components/timetable/ManualTaskModal';
import { OriginBadge } from '../components/timetable/OriginBadge';
import { RescheduleEntryModal } from '../components/timetable/RescheduleEntryModal';
import { TimetableEntryCard, type EntryHandlers } from '../components/timetable/TimetableEntryCard';
import { useAuth } from '../hooks/useAuth';
import { useCurrentTime } from '../hooks/useCurrentTime';
import { useToast } from '../hooks/useToast';
import { calendarApi, examApi } from '../services';
import { projectApi } from '../services/projectApi';
import { AUTO_MISSED_EVENT, describeAutoMiss } from '../services/scheduleApi';
import { timetableApi } from '../services/timetableApi';
import type { ApiError, Exam } from '../types';
import type { Project } from '../types/project';
import type { TimetableActionResult, TimetableDay, TimetableEntry } from '../types/timetable';
import { addDays } from '../utils/dates';
import { formatDate, formatMinutes } from '../utils/format';
import { formatHM, toMinutes, type ClockFormat } from '../utils/time';

type Row =
  | { kind: 'entry'; start: number; entry: TimetableEntry }
  | { kind: 'sleep'; start: number; from: string; to: string };

/**
 * The daily execution view. It shows the very same database records as the Calendar (generated sessions,
 * manual tasks, lectures, fixed events), so anything done here appears in the Calendar and the other way round.
 */
export default function TimetablePage() {
  const toast = useToast();
  const { user } = useAuth();
  const { parts } = useCurrentTime(user?.timezone);
  const today = parts.date;
  const nowMinutes = parts.hour * 60 + parts.minute;
  const format: ClockFormat = user?.clock_format ?? '24h';

  const [searchParams] = useSearchParams();
  const requested = searchParams.get('date'); // the Dashboard links missed work to /timetable?date=YYYY-MM-DD
  const [date, setDate] = useState(requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : today);
  const [day, setDay] = useState<TimetableDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exams, setExams] = useState<Pick<Exam, 'id' | 'name'>[]>([]);
  const [projects, setProjects] = useState<Pick<Project, 'id' | 'name'>[]>([]);

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TimetableEntry | null>(null);
  const [rescheduling, setRescheduling] = useState<TimetableEntry | null>(null);
  const [missing, setMissing] = useState<TimetableEntry | null>(null);
  const [deleting, setDeleting] = useState<TimetableEntry | null>(null);

  const load = useCallback(() => {
    return timetableApi
      .day(date)
      .then((d) => {
        setDay(d);
        setError(null);
        if (d.auto_missed && d.auto_missed.items.length > 0) toast.success(describeAutoMiss(d.auto_missed));
      })
      .catch((e: ApiError) => setError(e.message));
  }, [date, toast]);

  useEffect(() => {
    setDay(null);
    load();
  }, [load]);

  // the server missed and moved work in the background: show the new state
  useEffect(() => {
    window.addEventListener(AUTO_MISSED_EVENT, load);
    return () => window.removeEventListener(AUTO_MISSED_EVENT, load);
  }, [load]);

  useEffect(() => {
    examApi.list().then(setExams).catch(() => undefined);
    projectApi.list().then(setProjects).catch(() => undefined);
  }, []);

  const describe = (r: TimetableActionResult) => (r.progress ? `${r.message} ${r.progress.name}: ${r.progress.actual_progress}% done.` : r.message);

  async function run(entry: TimetableEntry, fn: () => Promise<TimetableActionResult>) {
    setBusyId(entry.id);
    try {
      toast.success(describe(await fn()));
      await load();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusyId(null);
    }
  }

  const handlers: EntryHandlers = {
    onComplete: (e) => run(e, () => timetableApi.complete(e.id)),
    onUncomplete: (e) => run(e, () => timetableApi.uncomplete(e.id)),
    onMiss: setMissing,
    onReschedule: setRescheduling,
    onEdit: setEditing,
    onDelete: setDeleting,
  };

  async function confirmDelete(entry: TimetableEntry) {
    setDeleting(null);
    setBusyId(entry.id);
    try {
      await calendarApi.deleteEvent(entry.source_id); // same record the Calendar shows
      toast.success('Task deleted.');
      await load();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setBusyId(null);
    }
  }

  // sleep blocks and entries on one timeline, ordered by start time
  const rows = useMemo<Row[]>(() => {
    if (!day) return [];
    const list: Row[] = [
      ...day.sleep_blocks.map((b): Row => ({ kind: 'sleep', start: toMinutes(b.start_time), from: b.start_time, to: b.end_time })),
      ...day.entries.map((entry): Row => ({ kind: 'entry', start: toMinutes(entry.start_time), entry })),
    ];
    return list.sort((a, b) => a.start - b.start);
  }, [day]);

  const nowIndex = date === today ? (rows.findIndex((r) => r.start > nowMinutes) === -1 ? rows.length : rows.findIndex((r) => r.start > nowMinutes)) : -1;
  const s = day?.summary;
  const isToday = date === today;

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-600 via-cyan-600 to-sky-600 p-4 text-white shadow-lg shadow-cyan-200 sm:p-5">
        <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button onClick={() => setDate(addDays(date, -1))} aria-label="Previous day" className="grid h-9 w-9 place-items-center rounded-full bg-white/15 text-lg ring-1 ring-white/30 transition hover:bg-white/25">‹</button>
            <button onClick={() => setDate(addDays(date, 1))} aria-label="Next day" className="grid h-9 w-9 place-items-center rounded-full bg-white/15 text-lg ring-1 ring-white/30 transition hover:bg-white/25">›</button>
            <div className="ml-2">
              <h1 className="text-2xl font-extrabold tracking-tight">Timetable</h1>
              <p className="text-sm text-white/85" aria-live="polite">{formatDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}{isToday && ' · Today'}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setDate(today)} className="rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-medium ring-1 ring-white/30 transition hover:bg-white/25">Today</button>
            <input type="date" aria-label="Pick a date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)}
              className="rounded-full bg-white/15 px-3 py-1.5 text-sm text-white ring-1 ring-white/30 [color-scheme:dark] focus:outline-none" />
            <button onClick={() => setAdding(true)} className="rounded-full bg-white px-4 py-1.5 text-sm font-bold text-teal-700 shadow-md transition hover:scale-[1.03]">＋ Add task</button>
          </div>
        </div>

        {s && (
          <div className="relative mt-4 flex flex-wrap gap-2 text-xs font-semibold" data-testid="timetable-summary">
            <span className="rounded-full bg-white/15 px-3 py-1 ring-1 ring-white/25">{s.total} items</span>
            <span className="rounded-full bg-white/15 px-3 py-1 ring-1 ring-white/25">{s.auto} auto</span>
            <span className="rounded-full bg-white/15 px-3 py-1 ring-1 ring-white/25">{s.manual} manual</span>
            <span className="rounded-full bg-white/15 px-3 py-1 ring-1 ring-white/25">{s.fixed} fixed</span>
            <span className="rounded-full bg-emerald-400/30 px-3 py-1 ring-1 ring-emerald-200/50">{s.completed} completed</span>
            <span className="rounded-full bg-red-400/30 px-3 py-1 ring-1 ring-red-200/50">{s.missed} missed</span>
            <span className="rounded-full bg-orange-300/30 px-3 py-1 ring-1 ring-orange-100/50">{s.rescheduled} rescheduled</span>
          </div>
        )}
      </div>

      {error && <ErrorMessage message={error} onRetry={load} />}
      {!day && !error && <Spinner label="Loading timetable…" />}

      {day && (
        <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
          <section aria-label="Daily timetable">
            {day.all_day.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-2">
                {day.all_day.map((a) => <span key={a.id} className="inline-flex items-center gap-2 rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-800">⚑ {a.title} <OriginBadge origin={a.origin} /></span>)}
              </div>
            )}

            {day.entries.length === 0 && (
              <p data-testid="timetable-empty" className="mb-3 rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
                Nothing is planned for this day yet. Add a task, or generate a plan from an exam or project.
              </p>
            )}

            <ol className="space-y-3">
              {rows.map((row, i) => (
                <Fragment key={row.kind === 'entry' ? row.entry.id : `sleep-${row.from}`}>
                  {nowIndex === i && <NowMarker minutes={nowMinutes} format={format} />}
                  {row.kind === 'sleep' ? (
                    <SleepRow from={row.from} to={row.to} format={format} />
                  ) : (
                    <TimetableEntryCard entry={row.entry} format={format} busy={busyId === row.entry.id} handlers={handlers} />
                  )}
                </Fragment>
              ))}
              {nowIndex === rows.length && <NowMarker minutes={nowMinutes} format={format} />}
            </ol>
          </section>

          <aside className="space-y-3" aria-label="Day overview">
            <DailyWorkloadSummary day={day.workload} />
            <section aria-label="Progress today" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <h3 className="font-semibold text-slate-800">Today’s work</h3>
              <p className="mt-1 text-xs text-slate-600">{formatMinutes(day.summary.completed_minutes)} done of {formatMinutes(day.summary.planned_minutes)} planned</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-emerald-500" style={{ width: `${day.summary.planned_minutes ? Math.min(100, (day.summary.completed_minutes / day.summary.planned_minutes) * 100) : 0}%` }} />
              </div>
            </section>
            <section aria-label="Free time" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <h3 className="font-semibold text-slate-800">Free time</h3>
              {day.free_slots.length === 0 ? <p className="mt-1 text-xs text-slate-500">No free time left on this day.</p> : (
                <ul className="mt-1 space-y-1 text-xs text-slate-600">
                  {day.free_slots.map((f) => <li key={f.start_time}>{formatHM(f.start_time, format)}–{formatHM(f.end_time === '00:00' ? '24:00' : f.end_time, format)} · {formatMinutes(f.minutes)}</li>)}
                </ul>
              )}
            </section>
            <section aria-label="Legend" className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
              <div className="flex items-center gap-2"><OriginBadge origin="AUTO" /> generated by an exam / project plan</div>
              <div className="mt-1.5 flex items-center gap-2"><OriginBadge origin="MANUAL" /> a task you added</div>
              <div className="mt-1.5 flex items-center gap-2"><OriginBadge origin="FIXED" /> lecture or fixed event</div>
            </section>
          </aside>
        </div>
      )}

      {adding && (
        <ManualTaskModal date={date} today={today} nowMinutes={nowMinutes} exams={exams} projects={projects} onClose={() => setAdding(false)}
          onSaved={(m) => { setAdding(false); toast.success(m); load(); }} />
      )}
      {editing && (
        <ManualTaskModal entry={editing} date={date} today={today} nowMinutes={nowMinutes} exams={exams} projects={projects} onClose={() => setEditing(null)}
          onSaved={(m) => { setEditing(null); toast.success(m); load(); }} />
      )}
      {rescheduling && (
        <RescheduleEntryModal entry={rescheduling} today={today} nowMinutes={nowMinutes} onClose={() => setRescheduling(null)}
          onSaved={(m) => { setRescheduling(null); toast.success(m); load(); }} />
      )}
      {missing && (
        <Modal title="Mark as missed" onClose={() => setMissing(null)}>
          <div className="space-y-3 text-sm">
            <p className="text-slate-700">“{missing.title}” will be marked as missed.{!missing.is_fixed && missing.is_work && ' You can also move it to the next free slot.'}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button onClick={() => setMissing(null)} className="rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button onClick={() => { const e = missing; setMissing(null); run(e, () => timetableApi.miss(e.id, false)); }}
                className="rounded-xl border border-red-300 px-4 py-2 font-semibold text-red-700 hover:bg-red-50">Mark as missed</button>
              {!missing.is_fixed && missing.is_work && (
                <button onClick={() => { const e = missing; setMissing(null); run(e, () => timetableApi.miss(e.id, true)); }}
                  className="rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700">Missed &amp; move to next free slot</button>
              )}
            </div>
          </div>
        </Modal>
      )}
      {deleting && (
        <Modal title="Delete task" onClose={() => setDeleting(null)}>
          <div className="space-y-3 text-sm">
            <p className="text-slate-700">Delete “{deleting.title}”? It is removed from the Calendar as well.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDeleting(null)} className="rounded-xl border border-slate-300 px-4 py-2 font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button onClick={() => confirmDelete(deleting)} className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white hover:bg-red-700">Delete</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SleepRow({ from, to, format }: { from: string; to: string; format: ClockFormat }) {
  return (
    <li data-testid="sleep-row" className="flex gap-3">
      <div className="w-24 shrink-0 pt-3 text-right text-xs font-semibold text-slate-500">
        <div>{formatHM(from, format)}</div>
        <div className="font-normal text-slate-400">{formatHM(to, format)}</div>
      </div>
      <div className="flex-1 rounded-2xl bg-gradient-to-r from-slate-700 to-slate-600 p-3 text-white shadow-sm">
        <p className="text-sm font-bold">😴 Sleep · protected</p>
        <p className="text-xs text-white/75">Nothing is scheduled in your sleep time.</p>
      </div>
    </li>
  );
}

function NowMarker({ minutes, format }: { minutes: number; format: ClockFormat }) {
  const hhmm = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  return (
    <li data-testid="now-marker" aria-label="Current time" className="flex items-center gap-3">
      <div className="w-24 shrink-0 text-right text-xs font-bold text-fuchsia-600">{formatHM(hhmm, format)}</div>
      <div className="flex flex-1 items-center gap-2">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-fuchsia-500" />
        <span className="h-px flex-1 bg-fuchsia-400" />
        <span className="text-[11px] font-bold uppercase tracking-wider text-fuchsia-600">Now</span>
      </div>
    </li>
  );
}
