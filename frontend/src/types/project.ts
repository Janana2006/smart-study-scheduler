import type { Priority, ProgressStatus, SessionStatus } from './index';

export type ProjectStatus = 'Active' | 'On hold' | 'Completed';
export type TaskStatus = 'Not started' | 'In progress' | 'Completed' | 'Missed' | 'Skipped';
export type ProjectSessionType = 'Work' | 'Final Review' | 'Submission Prep';

export interface ProjectProgress {
  actual_progress: number;
  expected_progress: number;
  progress_difference: number;
  progress_status: ProgressStatus | null;
  total_estimated_minutes: number;
  completed_minutes: number;
  remaining_minutes: number;
  total_tasks: number;
  completed_tasks: number;
  remaining_tasks: number;
  missed_tasks: number;
  overdue_tasks: number;
  days_remaining: number;
  total_sessions: number;
  completed_sessions: number;
  pending_sessions: number;
  overload_warning: boolean;
  overload_message: string | null;
}

export interface ProjectTask {
  id: number;
  project_id: number;
  title: string;
  description: string | null;
  estimated_minutes: number;
  completed_minutes: number;
  progress_percent: number;
  priority: Priority;
  status: TaskStatus;
  due_date: string | null;
  is_overdue: boolean;
  display_order: number;
  completed_at: string | null;
}

export interface ProjectSession {
  id: number;
  project_id: number;
  project_task_id: number | null;
  task: { id: number; title: string } | null;
  title: string;
  type: ProjectSessionType;
  scheduled_date: string;
  start_time: string;
  end_time: string;
  estimated_minutes: number;
  status: SessionStatus;
  completed_at: string | null;
}

export interface Project {
  id: number;
  name: string;
  description: string | null;
  project_type: string;
  start_date: string;
  deadline: string;
  daily_target_hours: number;
  final_review_days: number;
  priority: Priority;
  status: ProjectStatus;
  progress: ProjectProgress;
  upcoming_sessions: ProjectSession[];
  missed_tasks: ProjectTask[];
  overdue_tasks: ProjectTask[];
  tasks?: ProjectTask[];
  sessions?: ProjectSession[];
}

export interface ProjectInput {
  name: string;
  description: string | null;
  project_type: string;
  start_date: string;
  deadline: string;
  daily_target_hours: number;
  final_review_days: number;
  priority: Priority;
  status?: ProjectStatus;
}

export interface ProjectTaskInput {
  title: string;
  description: string | null;
  estimated_minutes: number;
  priority: Priority;
  due_date: string | null;
}

export interface ProjectPlanResult {
  sessions_created: number;
  total_planned_minutes: number;
  available_minutes: number;
  remaining_minutes: number;
  overload_warning: boolean;
  overload_message: string | null;
  late_tasks: number;
}

export interface ProjectTaskActionResult {
  message: string;
  task: ProjectTask;
  project: Project;
}

export interface ProjectSessionActionResult {
  message: string;
  session: ProjectSession;
  project: Project;
}
