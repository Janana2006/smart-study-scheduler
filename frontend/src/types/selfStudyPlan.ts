import type { SelfStudyCategory, SelfStudyPriority } from './selfStudy';

export type LessonStatus = 'Not started' | 'In progress' | 'Completed';

export interface SelfStudyLesson {
  id: number;
  plan_id: number;
  title: string;
  description: string | null;
  estimated_minutes: number;
  completed_minutes: number;
  remaining_minutes: number;
  progress_percent: number;
  priority: SelfStudyPriority;
  status: LessonStatus;
  display_order: number;
  completed_at: string | null;
  sessions_total: number;
  sessions_completed: number;
}

/** A study goal such as "Master Java in 2 months": end date, hours per day, lessons. */
export interface SelfStudyPlan {
  id: number;
  name: string;
  description: string | null;
  category: SelfStudyCategory;
  priority: SelfStudyPriority;
  start_date: string;
  end_date: string;
  daily_hours: number;
  status: 'Active' | 'Completed' | 'Archived';
  archived: boolean;
  days_remaining: number;
  days_left: number;
  lessons_total: number;
  lessons_completed: number;
  sessions_total: number;
  sessions_pending: number;
  sessions_completed: number;
  sessions_missed: number;
  next_session: { id: number; title: string; date: string; start_time: string; end_time: string } | null;
  total_minutes: number;
  completed_minutes: number;
  remaining_minutes: number;
  actual_progress: number;
  expected_progress: number;
  progress_difference: number;
  progress_status: 'Ahead' | 'On Track' | 'Behind' | 'Completed' | null;
  available_minutes: number;
  overload_warning: boolean;
  overload_message: string | null;
  lessons: SelfStudyLesson[];
}

export interface PlanGeneration {
  sessions_created: number;
  total_planned_minutes: number;
  available_minutes: number;
  remaining_minutes: number;
  overload_warning: boolean;
  overload_message: string | null;
}

export interface PlanInput {
  name?: string;
  description?: string | null;
  category?: SelfStudyCategory;
  priority?: SelfStudyPriority;
  start_date?: string;
  end_date?: string;
  daily_hours?: number;
  status?: 'Active' | 'Archived';
}

export interface LessonInput {
  title?: string;
  description?: string | null;
  estimated_minutes?: number;
  priority?: SelfStudyPriority;
}

export interface PlanResult {
  plan: SelfStudyPlan;
  generation: PlanGeneration;
  message: string;
  lesson?: SelfStudyLesson;
}
