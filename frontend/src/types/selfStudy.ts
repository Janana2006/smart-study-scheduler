export const SELF_STUDY_CATEGORIES = [
  'General learning', 'Reading', 'Coding practice', 'Language learning', 'Research', 'Revision', 'Other',
] as const;
export type SelfStudyCategory = (typeof SELF_STUDY_CATEGORIES)[number];

export type SelfStudyStatus = 'Pending' | 'In Progress' | 'Completed' | 'Missed' | 'Rescheduled' | 'Cancelled';
export type SelfStudyPriority = 'Low' | 'Medium' | 'High';

export interface SelfStudyTask {
  id: number; // calendar_events id: the same record the Timetable and the Calendar show
  entry_id: string; // event-12, the id used by the Timetable and Calendar APIs
  title: string;
  description: string | null;
  notes: string | null;
  event_type: 'self_study';
  label: 'SELF STUDY';
  study_category: SelfStudyCategory;
  origin: 'MANUAL' | 'AUTO';
  generation_type: 'manual' | 'automatic';
  date: string;
  start_time: string;
  end_time: string;
  start_at: string;
  end_at: string;
  estimated_minutes: number;
  completed_minutes: number;
  progress_percent: number;
  status: SelfStudyStatus;
  priority: SelfStudyPriority;
  is_fixed: boolean;
  is_locked: boolean;
  completed_at: string | null;
  reschedule_reason: string | null;
  original: { date: string; start_time: string; end_time: string } | null;
  rescheduled_from_id: number | null;
  linked: boolean;
  exam: { id: number; name: string } | null;
  lesson: { id: number; title: string } | null;
  project: { id: number; name: string } | null;
  project_task: { id: number; title: string } | null;
  plan: { id: number; name: string } | null;
  plan_lesson: { id: number; title: string } | null;
  has_conflict: boolean;
  conflicts_with: { id: string; title: string }[];
  actions: {
    can_complete: boolean; can_uncomplete: boolean; can_miss: boolean;
    can_reschedule: boolean; can_edit: boolean; can_delete: boolean;
  };
}

export interface SelfStudySummary {
  total_tasks: number;
  pending_tasks: number;
  in_progress_tasks: number;
  completed_tasks: number;
  missed_tasks: number;
  planned_minutes: number;
  completed_minutes: number;
  planned_hours: number;
  completed_hours: number;
  progress_percent: number;
}

export interface SelfStudyList {
  tasks: SelfStudyTask[];
  summary: SelfStudySummary;
}

export type SelfStudyFilter = 'all' | 'pending' | 'in_progress' | 'completed' | 'missed' | 'high' | 'week' | 'month';
export type SelfStudySort = 'date' | 'priority' | 'status' | 'duration' | 'recent';

export interface SelfStudyQuery {
  status?: 'Pending' | 'In Progress' | 'Completed' | 'Missed' | 'Rescheduled';
  priority?: SelfStudyPriority;
  period?: 'week' | 'month';
  sort?: SelfStudySort;
}

export interface SelfStudyInput {
  title?: string;
  notes?: string | null;
  category?: SelfStudyCategory;
  priority?: SelfStudyPriority;
  date?: string;
  start_time?: string | null;
  end_time?: string | null;
  estimated_minutes?: number;
  is_fixed?: boolean;
  is_locked?: boolean;
  auto_schedule?: boolean;
  exam_id?: number | null;
  lesson_id?: number | null;
  project_id?: number | null;
  project_task_id?: number | null;
  confirm_overload?: boolean;
  confirm_locked?: boolean;
  confirmed?: boolean;
}

export interface SelfStudyCreateResult {
  task: SelfStudyTask;
  auto_scheduled: boolean;
  message: string;
}

export interface SelfStudyActionResult {
  message: string;
  task: SelfStudyTask;
  progress: { type: 'exam' | 'project' | 'self_study'; id: number; name: string; actual_progress: number } | null;
  redistribution?: { status: string } | null;
  previous_task_id?: number;
}

export interface SelfStudyRescheduleInput {
  scheduled_date: string;
  start_time: string;
  end_time: string;
  confirm_overload?: boolean;
  confirm_locked?: boolean;
}
