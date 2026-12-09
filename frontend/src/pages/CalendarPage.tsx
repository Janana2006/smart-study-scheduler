import { useCallback, useEffect, useMemo, useState } from 'react';
import { AddEventModal, type EventModalMode } from '../components/calendar/AddEventModal';
import { CalendarFilters, DEFAULT_FILTERS, type FilterState } from '../components/calendar/CalendarFilters';
import { CalendarToolbar, type CalendarView } from '../components/calendar/CalendarToolbar';
import { ConflictWarningModal } from '../components/calendar/ConflictWarningModal';
import { DailySchedule } from '../components/calendar/DailySchedule';
import { DailyWorkloadSummary } from '../components/calendar/DailyWorkloadSummary';
import { EventLegend } from '../components/calendar/EventLegend';
import { FreeSlotPicker } from '../components/calendar/FreeSlotPicker';
import { LectureDetailsModal } from '../components/calendar/LectureDetailsModal';
import { MonthlyCalendar } from '../components/calendar/MonthlyCalendar';
import { RescheduleSummary } from '../components/calendar/RescheduleSummary';
import { UpcomingWorkList } from '../components/calendar/UpcomingWorkList';
import { WeeklyCalendar, weekDays } from '../components/calendar/WeeklyCalendar';
import { Modal } from '../components/calendar/Modal';
import { ErrorMessage, Spinner } from '../components/Feedback';
import { useAuth } from '../hooks/useAuth';
import { useCurrentTime } from '../hooks/useCurrentTime';
import { useToast } from '../hooks/useToast';
import { calendarApi, examApi } from '../services';
import { SCHEDULE_CHANGED_EVENT } from '../services/calendarApi';
import { projectApi } from '../services/projectApi';
import type { ApiError, Exam } from '../types';
import type { Project } from '../types/project';
import type {
  CalendarItem, CalendarPayload, Conflicts, EventFormType, EventResult, RescheduleSummaryData, SchedulingErrorData, Suggestion,
} from '../types/calendar';
import { addDays, addMonths, monthRange, startOfWeek } from '../utils/dates';
import { formatDate } from '../utils/format';
import { fromMinutes, toMinutes, type ClockFormat } from '../utils/time';
import { isPastSlot } from '../components/calendar/TimeGrid';

const PAST_MESSAGE = 'That time has already passed. Choose a time from now on.';

interface AddState { mode: EventModalMode; type?: EventFormType; date: string; start?: string; end?: string }
interface PendingMove { item: CalendarItem; date: string; start: string; end: string }

export default function CalendarPage() {
  const toast = useToast();
  const { user, updateUser } = useAuth();
  const { parts } = useCurrentTime(user?.timezone);
  const today = parts.date;
  const nowMinutes = parts.hour * 60 + parts.minute;
  const format: ClockFormat = user?.clock_format ?? '24h';

  const [view, setView] = useState<CalendarView>('week');
  const [anchor, setAnchor] = useState(today);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [data, setData] = useState<CalendarPayload | null>(null);
  const [upcoming, setUpcoming] = useState<CalendarItem[]>([]);
  const [exams, setExams] = useState<Pick<Exam, 'id' | 'name'>[]>([]);
  const [projects, setProjects] = useState<Pick<Project, 'id' | 'name'>[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [slotMenu, setSlotMenu] = useState<{ date: string; time: string } | null>(null);
  const [adding, setAdding] = useState<AddState | null>(null);
  const [selected, setSelected] = useState<CalendarItem | null>(null);
  const [summary, setSummary] = useState<RescheduleSummaryData | null>(null);
  const [rebalancing, setRebalancing] = useState(false);
  const [pending, setPending] = useState<{ move: PendingMove; kind: 'overload' | 'locked' | 'fixed'; error: SchedulingErrorData } | null>(null);
  const [alternatives, setAlternatives] = useState<{ move: PendingMove; message: string; suggestions: Suggestion[] } | null>(null);

  const range = useMemo(() => {
    if (view === 'day') return { start: anchor, end: anchor };
    if (view === 'week') { const s = startOfWeek(anchor); return { start: s, end: addDays(s, 6) }; }
    return monthRange(anchor);
  }, [view, anchor]);

  const load = useCallback(() => {
    calendarApi
      .get({
        start: range.start, end: range.end, type: filters.type || undefined, status: filters.status || undefined,
        include_sleep: true, include_free_slots: filters.showFree, include_fixed_events: filters.includeFixed,
      })
      .then((d) => { setData(d); setError(null); })
      .catch((e: ApiError) => setError(e.message));
    calendarApi.upcoming().then(setUpcoming).catch(() => setUpcoming([]));
  }, [range, filters]);

  useEffect(load, [load]);
  useEffect(() => {
    window.addEventListener(SCHEDULE_CHANGED_EVENT, load);
    return () => window.removeEventListener(SCHEDULE_CHANGED_EVENT, load);
  }, [load]);
  useEffect(() => {
    examApi.list().then(setExams).catch(() => setExams([]));
    projectApi.list().then(setProjects).catch(() => setProjects([]));
  }, []);

  const label = view === 'month'
    ? formatDate(`${anchor.slice(0, 7)}-01`, { month: 'long', year: 'numeric' })
    : view === 'day' ? formatDate(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : `${formatDate(range.start, { day: 'numeric', month: 'short' })} – ${formatDate(range.end, { day: 'numeric', month: 'short', year: 'numeric' })}`;

  function step(dir: 1 | -1) {
    setAnchor((a) => (view === 'month' ? addMonths(a, dir) : addDays(a, dir * (view === 'week' ? 7 : 1))));
  }

  function openAdd(kind: 'fixed' | 'lecture' | 'work', type?: EventFormType, date = anchor < today ? today : anchor, start?: string) {
    setSlotMenu(null);
    setAdding({ mode: kind, type, date, start, end: start ? fromMinutes(Math.min(1439, toMinutes(start) + 60)) : undefined });
  }

  function onSaved(result: EventResult) {
    setAdding(null);
    if (result.cancelled) return;
    const s = result.summary;
    if (s && (s.moved_count > 0 || s.unresolved.length > 0)) setSummary(s);
    toast.success(result.message ?? 'Saved.');
    load();
  }

  // ---------------------------------------------------------------- dragging
  const items = data?.events ?? [];

  /** Quick local checks so an impossible drop is refused immediately (the server checks again). */
  function localRejection(m: PendingMove): string | null {
    const s = toMinutes(m.start);
    const e = toMinutes(m.end);
    if ((data?.sleep_blocks ?? []).some((b) => b.date === m.date && s < toMinutes(b.end_time) && e > toMinutes(b.start_time))) {
      return 'That time falls in your sleep period. Choose another time.';
    }
    if (m.item.source !== 'calendar_event' || !m.item.is_fixed) {
      const clash = items.find((x) => x.id !== m.item.id && !x.all_day && x.date === m.date && !['Rescheduled', 'Missed', 'Skipped', 'Cancelled'].includes(x.status)
        && toMinutes(x.start_time) < e && (x.end_time === '00:00' ? 1440 : toMinutes(x.end_time)) > s);
      if (clash) return `This time is already occupied by ${clash.is_fixed ? 'a fixed event' : 'another session'} (${clash.title}).`;
    }
    return null;
  }

  async function dropItem(item: CalendarItem, date: string, start: string) {
    if (isPastSlot(date, start, today, nowMinutes)) {
      toast.error(PAST_MESSAGE);
      return;
    }
    if (!(item.movable || (item.source === 'calendar_event' && item.is_fixed))) {
      if (item.source === 'exam' || item.source === 'project') toast.error('Exam dates and deadlines are changed in their own settings.');
      return;
    }
    if (toMinutes(start) + item.minutes > 1440) {
      toast.error('That would run past midnight, into your sleep time. Choose an earlier start.');
      return;
    }
    const end = fromMinutes(toMinutes(start) + item.minutes);
    await tryMove({ item, date, start, end }, {});
  }

  async function tryMove(move: PendingMove, flags: { confirm_overload?: boolean; confirm_locked?: boolean; confirmed?: boolean }) {
    const rejected = !flags.confirmed ? localRejection(move) : null;
    if (rejected) {
      toast.error(rejected);
      return;
    }
    const { item, date, start, end } = move;
    try {
      if (item.source === 'study_session' || item.source === 'project_session') {
        await calendarApi.rescheduleSession(item.source, item.source_id, { scheduled_date: date, start_time: start, end_time: end, ...flags });
        toast.success('Moved. The old time is kept in the history.');
      } else {
        const res = await calendarApi.updateEvent(item.source_id, {
          start_at: `${date} ${start}`, end_at: `${date} ${end}`, ...flags, ...(flags.confirmed ? { conflict_action: 'move' as const } : {}),
        });
        if (res.summary && (res.summary.moved_count > 0 || res.summary.unresolved.length > 0)) setSummary(res.summary);
        toast.success('Moved.');
      }
      setPending(null);
      setAlternatives(null);
      load();
    } catch (e) {
      const err = e as ApiError;
      const d = (err.data ?? {}) as SchedulingErrorData;
      if (d.code === 'overload_confirmation_required') setPending({ move, kind: 'overload', error: d });
      else if (d.code === 'locked_confirmation_required') setPending({ move, kind: 'locked', error: d });
      else if (d.code === 'fixed_move_confirmation_required') setPending({ move, kind: 'fixed', error: d });
      else if (d.code === 'sleep_time' || d.code === 'slot_occupied') {
        toast.error(err.message);
        setAlternatives({ move, message: err.message, suggestions: d.suggestions ?? [] });
      } else toast.error(err.message);
    }
  }

  async function rebalance() {
    setRebalancing(true);
    try {
      const res = await calendarApi.rebalance();
      setSummary(res.summary);
      load();
    } catch (e) {
      toast.error((e as ApiError).message);
    } finally {
      setRebalancing(false);
    }
  }

  async function changeFormat(next: ClockFormat) {
    try {
      updateUser(await calendarApi.saveSettings({ clock_format: next }));
    } catch (e) {
      toast.error((e as ApiError).message);
    }
  }

  if (error && !data) return <ErrorMessage message={error} onRetry={load} />;
  if (!data) return <Spinner label="Loading your calendar…" />;

  const selectedWorkload = data.workload.find((w) => w.date === (view === 'day' ? anchor : today)) ?? data.workload.find((w) => w.date === anchor);
  const shared = {
    events: data.events, freeSlots: data.free_slots ?? [],
    showFree: filters.showFree, format, today, nowMinutes,
    onSlotClick: (date: string, time: string) => setSlotMenu({ date, time }),
    onPastSlotClick: () => toast.error(PAST_MESSAGE),
    onSelect: setSelected, onDropItem: dropItem,
  };
  const overloaded = data.workload.filter((w) => w.is_overloaded);
  const moveConflicts = pending?.error.conflicts && !Array.isArray(pending.error.conflicts) ? (pending.error.conflicts as Conflicts) : null;

  return (
    <div className="space-y-4">
      <CalendarToolbar
        view={view} label={label} onView={setView} onPrev={() => step(-1)} onNext={() => step(1)} onToday={() => setAnchor(today)}
        onAdd={(k) => openAdd(k)} onRebalance={rebalance} rebalancing={rebalancing} format={format} onFormat={changeFormat}
      />
      <CalendarFilters value={filters} onChange={setFilters} />
      <EventLegend />

      {overloaded.length > 0 && (
        <div role="alert" data-testid="overload-warning" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="font-semibold">This day is overloaded. Flexible work has been moved to the next available slots.</p>
          <p className="text-xs">Overloaded: {overloaded.map((o) => formatDate(o.date, { weekday: 'short', day: 'numeric', month: 'short' })).join(', ')}. Use “Rebalance” to move flexible work.</p>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1fr_18rem]">
        <div className="min-w-0">
          {view === 'week' && <WeeklyCalendar anchor={anchor} {...shared} />}
          {view === 'day' && <DailySchedule date={anchor} workload={selectedWorkload} {...shared} />}
          {view === 'month' && <MonthlyCalendar anchor={anchor} events={data.events} workload={data.workload} today={today} onOpenDay={(d) => { setAnchor(d); setView('day'); }} />}
        </div>
        <div className="space-y-3">
          {view !== 'day' && selectedWorkload && <DailyWorkloadSummary day={selectedWorkload} detailed={false} />}
          {view === 'week' && (
            <section aria-label="Week workload" className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <h3 className="font-semibold text-slate-800">This week</h3>
              <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                {weekDays(anchor).map((d) => {
                  const w = data.workload.find((x) => x.date === d);
                  return <li key={d} className="flex justify-between"><span>{formatDate(d, { weekday: 'short', day: 'numeric' })}</span><span>{w ? w.daily_status : '—'}</span></li>;
                })}
              </ul>
            </section>
          )}
          <UpcomingWorkList items={upcoming} format={format} onSelect={setSelected} />
        </div>
      </div>

      {slotMenu && (
        <Modal title={`Add to ${formatDate(slotMenu.date, { weekday: 'short', day: 'numeric', month: 'short' })} at ${slotMenu.time}`} onClose={() => setSlotMenu(null)}>
          <ul className="grid gap-2 sm:grid-cols-2" aria-label="Add to this time slot">
            {([
              ['Add fixed event', 'fixed', undefined], ['Add lecture', 'lecture', 'lecture'], ['Add exam study', 'work', 'study'],
              ['Add project work', 'work', 'project_work'], ['Add revision', 'work', 'revision'], ['Add past paper', 'work', 'past_paper'],
              ['Add unavailable time', 'fixed', 'unavailable'],
            ] as [string, EventModalMode, EventFormType | undefined][]).map(([text, kind, type]) => (
              <li key={text}>
                <button onClick={() => openAdd(kind, type, slotMenu.date, slotMenu.time)} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-left text-sm font-medium text-slate-800 hover:bg-slate-50">{text}</button>
              </li>
            ))}
          </ul>
        </Modal>
      )}

      {adding && (
        <AddEventModal mode={adding.mode} initialType={adding.type} date={adding.date} startTime={adding.start} endTime={adding.end}
          exams={exams} projects={projects} onClose={() => setAdding(null)} onSaved={onSaved} />
      )}
      {selected && (
        <LectureDetailsModal item={selected} format={format} onClose={() => setSelected(null)}
          onChanged={(m) => { setSelected(null); toast.success(m); load(); }} onError={(m) => toast.error(m)} />
      )}
      {summary && <RescheduleSummary summary={summary} onClose={() => setSummary(null)} />}

      {alternatives && (
        <Modal title="That time is not available" onClose={() => setAlternatives(null)}>
          <div className="space-y-3 text-sm">
            <p role="alert" className="rounded-lg bg-red-50 p-2 font-medium text-red-800">{alternatives.message}</p>
            <FreeSlotPicker slots={alternatives.suggestions} onPick={(s) => tryMove({ ...alternatives.move, date: s.date, start: s.start_time, end: s.end_time }, {})} />
          </div>
        </Modal>
      )}

      {pending?.kind === 'overload' && (
        <ConflictWarningModal title="This day would be overloaded" message="Moving this work here makes the day overloaded. Move it anyway?"
          workload={pending.error.workload} confirmLabel="Move anyway" onCancel={() => setPending(null)}
          onConfirm={() => tryMove(pending.move, { confirm_overload: true })} />
      )}
      {pending?.kind === 'locked' && (
        <ConflictWarningModal title="This work is locked" message="This work is locked. Move it anyway?" confirmLabel="Move anyway"
          onCancel={() => setPending(null)} onConfirm={() => tryMove(pending.move, { confirm_locked: true })} />
      )}
      {pending?.kind === 'fixed' && (
        <ConflictWarningModal title="Move a fixed event?" message="Fixed events are never moved automatically. Moving it may affect the work below."
          affected={[...(moveConflicts?.movable ?? []), ...(moveConflicts?.blocked ?? [])]}
          confirmLabel="Move event and move affected work" onCancel={() => setPending(null)}
          onConfirm={() => tryMove(pending.move, { confirmed: true })} />
      )}
    </div>
  );
}
