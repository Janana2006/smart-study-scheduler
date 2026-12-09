import type { TimetableEntry } from './timetable';

export type WorkloadStatus = 'Free' | 'Balanced' | 'Almost full' | 'Full' | 'Overloaded';

export type OverallStatus = 'No work planned' | 'Not started' | 'In progress' | 'On track' | 'Needs attention' | 'Behind' | 'Completed';

/** The day's numbers: work only (lectures and other fixed events are not counted as work). */
export interface DashboardToday {
  date: string; // YYYY-MM-DD in the user's timezone
  timezone: string;
  planned_minutes: number;
  completed_minutes: number;
  remaining_minutes: number;
  completed_tasks: number;
  total_tasks: number;
  daily_capacity_minutes: number;
  capacity_used_percentage: number;
  workload_status: WorkloadStatus;
}

/** ONE figure for exam sessions, project sessions, self-study tasks and manual tasks together. */
export interface OverallProgress {
  completed_tasks: number;
  total_tasks: number;
  remaining_tasks: number;
  completed_minutes: number;
  total_planned_minutes: number;
  remaining_minutes: number;
  percentage: number;
  expected_percentage?: number;
  status: OverallStatus;
}

export interface FocusItem {
  id: string; // the Timetable / Calendar entry id: study-1, project-2, event-3
  title: string;
  event_type: string;
  category: string;
  origin: 'AUTO' | 'MANUAL' | 'FIXED';
  source: string;
  start_time: string;
  end_time: string;
  minutes: number;
  priority: 'Low' | 'Medium' | 'High';
  related_name: string | null;
  status: string;
  is_fixed: boolean;
  is_work: boolean;
  deadline: string | null;
  can_complete: boolean;
}

export type DeadlineStatus = 'Overdue' | 'Due today' | 'Due within 3 days' | 'Due within 7 days' | 'Later';

export interface DeadlineItem {
  type: 'exam' | 'project' | 'self_study_plan' | 'fixed_event';
  id: number;
  title: string;
  date: string;
  time: string | null;
  days_remaining: number;
  deadline_status: DeadlineStatus;
  progress: number | null;
  warning: boolean;
  link: string;
  link_label: string;
}

export interface MissedItem {
  id: string;
  title: string;
  date: string;
  start_time: string;
  end_time: string;
  minutes: number;
  event_type: string;
  category: string;
  origin: 'AUTO' | 'MANUAL' | 'FIXED';
  related_name: string | null;
  status: 'Missed' | 'Overdue';
  priority: string;
  can_reschedule: boolean;
}

export interface Dashboard {
  user: { id: number; name: string };
  today: DashboardToday;
  overall_progress: OverallProgress;
  today_timetable: TimetableEntry[];
  focus_items: FocusItem[];
  upcoming_deadlines: DeadlineItem[];
  missed_items: MissedItem[];
}
