import type { CalendarItem, CalendarPayload, DailyWorkload, DashboardNow } from '../types/calendar';

/** Builders for API-shaped calendar data used inside tests only. The app itself contains no sample data. */
export function makeItem(over: Partial<CalendarItem> = {}): CalendarItem {
  return {
    id: 'study-1', source: 'study_session', source_id: 1, title: 'SQL study', date: '2026-12-08',
    start_time: '09:00', end_time: '10:00', start_at: '2026-12-08 09:00', end_at: '2026-12-08 10:00', minutes: 60,
    event_type: 'study', category: 'exam_study', is_fixed: false, kind: 'flexible', is_locked: false, is_work: true,
    status: 'Pending', priority: 'Medium', exam_id: 1, project_id: null, related_name: 'Databases', lesson: null, task: null,
    notes: null, due_date: null, reschedule_reason: null, rescheduled_from_id: null, original: null, all_day: false,
    movable: true, has_conflict: false, conflicts_with: [], ...over,
  };
}

export function makeLecture(over: Partial<CalendarItem> = {}): CalendarItem {
  return makeItem({
    id: 'event-7', source: 'calendar_event', source_id: 7, title: 'Database lecture', start_time: '19:00', end_time: '21:00',
    start_at: '2026-12-08 19:00', end_at: '2026-12-08 21:00', minutes: 120, event_type: 'lecture', category: 'lecture',
    is_fixed: true, kind: 'fixed', is_work: false, movable: false, exam_id: null, related_name: null, ...over,
  });
}

export function makeWorkload(over: Partial<DailyWorkload> = {}): DailyWorkload {
  return {
    date: '2026-12-08', daily_available_minutes: 1200, daily_fixed_event_minutes: 120, daily_planned_minutes: 120,
    daily_free_minutes: 960, capacity_minutes: 480, daily_remaining_capacity: 360, workload_percentage: 25,
    daily_status: 'Balanced', is_overloaded: false, ...over,
  };
}

export const WEEK = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];

export function makePayload(over: Partial<CalendarPayload> = {}): CalendarPayload {
  return {
    range: { start: WEEK[0], end: WEEK[6] }, timezone: 'UTC', events: [],
    sleep_blocks: WEEK.map((date) => ({ date, start_time: '00:00', end_time: '04:00' })),
    free_slots: [], workload: WEEK.map((date) => makeWorkload({ date, daily_planned_minutes: 0, workload_percentage: 0 })), ...over,
  };
}

export function makeNow(over: Partial<DashboardNow> = {}): DashboardNow {
  return {
    server_time: '2026-12-08T10:00:00+00:00', timezone: 'UTC', clock_format: '24h', is_sleep_time: false,
    sleep: { start: '00:00', end: '04:00' }, current_event: null, next_event: null, today_workload: makeWorkload(), today_items: [], ...over,
  };
}
