import type { Priority } from './index';

export type EventType =
  | 'lecture' | 'exam' | 'project_deadline' | 'dentist' | 'job' | 'unavailable' | 'meeting'
  | 'study' | 'self_study' | 'revision' | 'project_work' | 'past_paper' | 'final_revision' | 'final_review' | 'project_review';

export type Category =
  | 'lecture' | 'exam' | 'exam_study' | 'self_study' | 'exam_revision' | 'project_work' | 'project_review'
  | 'past_paper' | 'fixed_appointment' | 'unavailable';

export type CalendarSource = 'study_session' | 'project_session' | 'calendar_event' | 'exam' | 'project';
export type DailyStatus = 'Balanced' | 'Almost full' | 'Full' | 'Overloaded';

export interface CalendarItem {
  id: string; // study-12 | project-3 | event-7 | exam-5 | deadline-2
  source: CalendarSource;
  source_id: number;
  title: string;
  date: string; // YYYY-MM-DD
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  start_at: string; // YYYY-MM-DD HH:mm
  end_at: string;
  minutes: number;
  event_type: EventType;
  category: Category;
  is_fixed: boolean;
  kind: 'fixed' | 'flexible';
  is_locked: boolean;
  is_work: boolean;
  status: string;
  priority: Priority;
  exam_id: number | null;
  project_id: number | null;
  related_name: string | null;
  lesson: { id: number; title: string } | null;
  task: { id: number; title: string } | null;
  notes: string | null;
  due_date: string | null;
  reschedule_reason: string | null;
  rescheduled_from_id: number | null;
  original: { date: string; start_time: string; end_time: string } | null;
  all_day: boolean;
  movable: boolean;
  has_conflict: boolean;
  conflicts_with: { id: string; title: string }[];
  /** Self study only: General learning, Reading, Coding practice... */
  /** Self study plan session: the plan and the lesson it belongs to. */
  plan?: { id: number; name: string } | null;
  plan_lesson?: { id: number; title: string } | null;
  study_category?: string | null;
  generation_type?: 'manual' | 'automatic' | null;
  completed_minutes?: number | null;
}

export interface SleepBlockData { date: string; start_time: string; end_time: string }
export interface FreeSlot {
  date: string; start_time: string; end_time: string; minutes: number;
  daily_remaining_capacity?: number; daily_status?: DailyStatus;
}
export interface Suggestion { date: string; start_time: string; end_time: string; minutes: number; label: string }

export interface DailyWorkload {
  date: string;
  daily_available_minutes: number;
  daily_fixed_event_minutes: number;
  daily_planned_minutes: number;
  daily_free_minutes: number;
  capacity_minutes: number;
  daily_remaining_capacity: number;
  workload_percentage: number;
  daily_status: DailyStatus;
  is_overloaded: boolean;
}

export interface CalendarPayload {
  range: { start: string; end: string };
  timezone: string;
  events: CalendarItem[];
  sleep_blocks?: SleepBlockData[];
  free_slots?: FreeSlot[];
  workload: DailyWorkload[];
}

export interface ConflictRow {
  source: CalendarSource; id: number; title: string; type: string; date: string;
  start_time: string; end_time: string; minutes: number; status: string; is_fixed: boolean; is_locked: boolean;
}
export interface Conflicts { movable: ConflictRow[]; blocked: ConflictRow[]; preserved: ConflictRow[] }

export interface MovedRow {
  status: 'moved' | 'unresolved' | 'skipped';
  title: string; minutes: number; reason: string;
  from: { date: string; start_time: string; end_time: string };
  to: { date: string; start_time: string; end_time: string } | null;
  affected: { type: string | null; id: number | null; name: string };
  remaining_work_minutes?: number; available_minutes?: number; required_additional_minutes_per_day?: number; message?: string;
}

export interface RescheduleSummaryData {
  moved: MovedRow[]; unresolved: MovedRow[]; preserved: ConflictRow[]; blocked: ConflictRow[];
  moved_count: number; message: string | null; notice: string | null; overload_warning: boolean;
  overloaded_days?: DailyWorkload[];
}

export interface DashboardNow {
  server_time: string;
  timezone: string;
  clock_format: '12h' | '24h';
  is_sleep_time: boolean;
  sleep: { start: string; end: string };
  current_event: CalendarItem | null;
  next_event: (CalendarItem & { seconds_until_start: number }) | null;
  today_workload: DailyWorkload;
  today_items: Pick<CalendarItem, 'id' | 'title' | 'event_type' | 'category' | 'is_fixed' | 'status' | 'start_at' | 'end_at' | 'is_work'>[];
}

export type EventFormType = Exclude<EventType, 'exam' | 'project_deadline'>;

export interface EventInput {
  title: string;
  event_type: EventFormType;
  start_at?: string | null;
  end_at?: string | null;
  estimated_minutes?: number | null;
  priority?: Priority;
  is_fixed?: boolean;
  is_locked?: boolean;
  notes?: string | null;
  due_date?: string | null;
  source_type?: 'exam' | 'project' | 'manual' | null;
  source_id?: number | null;
  auto_schedule?: boolean;
  conflict_action?: 'move' | 'keep' | 'cancel' | null;
  dry_run?: boolean;
  confirm_overload?: boolean;
  confirm_locked?: boolean;
  confirmed?: boolean;
}

export interface EventResult {
  event: CalendarItem | null;
  summary?: RescheduleSummaryData | null;
  conflicts?: Conflicts | null;
  cancelled?: boolean;
  dry_run?: boolean;
  auto_scheduled?: boolean;
  message?: string;
}

/** Extra payload the API attaches to scheduling errors (see SchedulingConflictException). */
export interface SchedulingErrorData {
  code?: 'sleep_time' | 'slot_occupied' | 'conflicts_found' | 'overload_confirmation_required'
    | 'locked_confirmation_required' | 'fixed_move_confirmation_required' | 'no_free_slot';
  conflicts?: Conflicts | ConflictRow[];
  suggestions?: Suggestion[];
  workload?: DailyWorkload;
  remaining_work_minutes?: number;
  available_minutes?: number;
  required_additional_minutes_per_day?: number;
}

export interface UserSettings {
  timezone: string;
  clock_format: '12h' | '24h';
  daily_max_work_hours: number;
  sleep_start: string;
  sleep_end: string;
}
