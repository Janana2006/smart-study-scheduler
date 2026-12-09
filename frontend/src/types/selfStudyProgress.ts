export type SelfStudyProgressStatus = 'Ahead' | 'On Track' | 'Behind' | 'Completed';

export interface SelfStudyDay {
  date: string;
  planned_minutes: number;
  completed_minutes: number;
  sessions_completed: number;
}

export interface SelfStudyCategoryProgress {
  category: string;
  planned_minutes: number;
  completed_minutes: number;
  percent: number;
  sessions: number;
}

export interface SelfStudyPlanProgressRow {
  id: number;
  name: string;
  end_date: string;
  days_remaining: number;
  daily_hours: number;
  status: string;
  actual_progress: number;
  expected_progress: number;
  progress_status: SelfStudyProgressStatus | null;
  lessons_total: number;
  lessons_completed: number;
}

/** Overall self-study progress: plan lessons and single sessions together. */
export interface SelfStudyProgress {
  actual_progress: number;
  expected_progress: number;
  progress_difference: number;
  progress_status: SelfStudyProgressStatus | null;
  total_minutes: number;
  completed_minutes: number;
  remaining_minutes: number;
  plans_total: number;
  plans_completed: number;
  plans_active: number;
  lessons_total: number;
  lessons_completed: number;
  sessions_total: number;
  sessions_completed: number;
  sessions_pending: number;
  sessions_missed: number;
  single_sessions: number;
  streak_days: number;
  this_week: { from: string; to: string; planned_minutes: number; completed_minutes: number; sessions_completed: number; sessions_total: number };
  last_7_days: SelfStudyDay[];
  by_category: SelfStudyCategoryProgress[];
  plans: SelfStudyPlanProgressRow[];
  overload_warnings: { plan_id: number; name: string; message: string }[];
}

export interface SelfStudyActivityItem {
  id: number;
  action: 'task_completed' | 'task_uncompleted' | 'task_missed' | string;
  label: string;
  title: string;
  minutes: number;
  linked: boolean;
  old_status: string | null;
  new_status: string | null;
  at: string; // YYYY-MM-DD HH:mm in the user's timezone
}
