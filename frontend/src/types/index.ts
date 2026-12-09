export type Difficulty = 'Easy' | 'Medium' | 'Difficult';
export type Priority = 'Low' | 'Medium' | 'High';
export type LessonStatus = 'Not started' | 'In progress' | 'Completed';
export type SessionType = 'Study' | 'Revision' | 'Final Revision' | 'Past Paper';
export type SessionStatus = 'Pending' | 'In Progress' | 'Completed' | 'Missed' | 'Skipped' | 'Rescheduled';
export type ProgressStatus = 'Ahead' | 'On Track' | 'Behind';

export interface User {
  id: number;
  name: string;
  email: string;
  // scheduling settings (the API always sends them; optional so older fixtures still type-check)
  timezone?: string;
  clock_format?: '12h' | '24h';
  daily_max_work_hours?: number;
  sleep_start?: string;
  sleep_end?: string;
}

export interface Progress {
  actual_progress: number;
  expected_progress: number;
  progress_difference: number;
  progress_status: ProgressStatus | null;
  total_estimated_minutes: number;
  completed_minutes: number;
  remaining_minutes: number;
  total_lessons: number;
  completed_lessons: number;
  remaining_lessons: number;
  days_remaining: number;
  total_sessions: number;
  completed_sessions: number;
  pending_sessions: number;
  missed_sessions: number;
  overload_warning: boolean;
  overload_message: string | null;
}

export interface Lesson {
  id: number;
  exam_id: number;
  title: string;
  description: string | null;
  estimated_minutes: number;
  completed_minutes: number;
  progress_percent: number;
  difficulty: Difficulty;
  priority: Priority;
  status: LessonStatus;
  display_order: number;
  completed_at: string | null;
}

export interface StudySession {
  id: number;
  exam_id: number;
  lesson_id: number | null;
  lesson: { id: number; title: string } | null;
  title: string;
  type: SessionType;
  scheduled_date: string; // YYYY-MM-DD
  start_time: string; // HH:mm
  end_time: string; // HH:mm
  estimated_minutes: number;
  status: SessionStatus;
  completed_at: string | null;
  is_fixed?: boolean;
  is_locked?: boolean;
  rescheduled_from_id?: number | null;
  reschedule_reason?: string | null;
}

export interface Exam {
  id: number;
  name: string;
  subject: string;
  exam_date: string;
  exam_time: string | null;
  study_start_date: string;
  final_revision_days: number;
  daily_max_study_hours: number;
  progress: Progress;
  upcoming_sessions: StudySession[];
  missed_sessions: StudySession[];
  lessons?: Lesson[];
  study_sessions?: StudySession[];
}

export interface ExamInput {
  name: string;
  subject: string;
  exam_date: string;
  exam_time: string | null;
  study_start_date: string;
  final_revision_days: number;
  daily_max_study_hours: number;
}

export interface LessonInput {
  title: string;
  description: string | null;
  estimated_minutes: number;
  difficulty: Difficulty;
  priority: Priority;
}

export interface PlanResult {
  sessions_created: number;
  total_planned_minutes: number;
  available_minutes: number;
  remaining_minutes: number;
  overload_warning: boolean;
  overload_message: string | null;
}

export interface RescheduleInput {
  scheduled_date: string;
  start_time: string;
  end_time: string;
  confirm_overload?: boolean;
  confirm_locked?: boolean;
}

export interface SessionActionResult {
  message: string;
  session: StudySession;
  exam: Exam;
}

export interface ApiError {
  status: number;
  message: string;
  errors: Record<string, string[]>;
  /** Full response body, used for scheduling errors (code, conflicts, suggestions, workload). */
  data?: Record<string, unknown>;
}
