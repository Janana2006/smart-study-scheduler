import type { Project, ProjectProgress, ProjectSession, ProjectTask } from '../types/project';

/** Builders for API-shaped responses used inside tests only. The app itself contains no sample data. */
export function makeProjectProgress(over: Partial<ProjectProgress> = {}): ProjectProgress {
  return {
    actual_progress: 0, expected_progress: 0, progress_difference: 0, progress_status: null,
    total_estimated_minutes: 0, completed_minutes: 0, remaining_minutes: 0,
    total_tasks: 0, completed_tasks: 0, remaining_tasks: 0, missed_tasks: 0, overdue_tasks: 0,
    days_remaining: 0, total_sessions: 0, completed_sessions: 0, pending_sessions: 0,
    overload_warning: false, overload_message: null, ...over,
  };
}

export function makeTask(over: Partial<ProjectTask> = {}): ProjectTask {
  return {
    id: 1, project_id: 1, title: 'Literature review', description: null, estimated_minutes: 120,
    completed_minutes: 0, progress_percent: 0, priority: 'Medium', status: 'Not started',
    due_date: null, is_overdue: false, display_order: 1, completed_at: null, ...over,
  };
}

export function makeProjectSession(over: Partial<ProjectSession> = {}): ProjectSession {
  return {
    id: 1, project_id: 1, project_task_id: 1, task: { id: 1, title: 'Literature review' },
    title: 'Work: Literature review', type: 'Work', scheduled_date: '2099-01-10',
    start_time: '09:00', end_time: '10:00', estimated_minutes: 60, status: 'Pending', completed_at: null, ...over,
  };
}

export function makeProject(over: Partial<Project> = {}): Project {
  return {
    id: 1, name: 'MSc Dissertation', description: 'Final thesis', project_type: 'Dissertation',
    start_date: '2099-01-01', deadline: '2099-03-01', daily_target_hours: 3, final_review_days: 2,
    priority: 'High', status: 'Active', progress: makeProjectProgress(),
    upcoming_sessions: [], missed_tasks: [], overdue_tasks: [], tasks: [], sessions: [], ...over,
  };
}
