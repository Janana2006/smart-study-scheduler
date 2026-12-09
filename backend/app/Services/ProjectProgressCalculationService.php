<?php

namespace App\Services;

use App\Models\Project;
use Carbon\Carbon;

class ProjectProgressCalculationService
{
    public function __construct(private ProjectTimetableGeneratorService $generator)
    {
    }

    /** Every value is calculated from database records. Skipped tasks are excluded from the totals. */
    public function calculate(Project $project, ?Carbon $today = null): array
    {
        $today = ($today ?? Carbon::today())->copy()->startOfDay();
        $project->loadMissing(['tasks', 'sessions']);

        $tasks = $project->tasks->where('status', '!=', 'Skipped');
        $sessions = $project->sessions->where('status', '!=', 'Rescheduled');

        $totalMinutes = (int) $tasks->sum('estimated_minutes');
        $doneMinutes = (int) $tasks->sum(fn ($t) => min($t->completed_minutes, $t->estimated_minutes));
        $actual = $totalMinutes > 0 ? $doneMinutes / $totalMinutes * 100 : 0.0;

        $start = $project->start_date->copy()->startOfDay();
        $end = $project->deadline->copy()->startOfDay();
        $totalDays = max(1, (int) $start->diffInDays($end, false));
        $elapsed = min($totalDays, max(0, (int) $start->diffInDays($today, false)));
        $expected = $elapsed / $totalDays * 100;

        $difference = $actual - $expected;
        $status = null; // nothing to judge until the project has tasks
        if ($tasks->isNotEmpty()) {
            $status = $difference > 5 ? 'Ahead' : ($difference < -5 ? 'Behind' : 'On Track');
        }

        $remainingMinutes = max(0, $totalMinutes - $doneMinutes);
        $available = $this->generator->availableMinutes($project, $today);
        $overload = $remainingMinutes > $available;

        return [
            'actual_progress' => round($actual, 1),
            'expected_progress' => round($expected, 1),
            'progress_difference' => round($difference, 1),
            'progress_status' => $status,
            'total_estimated_minutes' => $totalMinutes,
            'completed_minutes' => $doneMinutes,
            'remaining_minutes' => $remainingMinutes,
            'total_tasks' => $tasks->count(),
            'completed_tasks' => $tasks->where('status', 'Completed')->count(),
            'remaining_tasks' => $tasks->where('status', '!=', 'Completed')->count(),
            'missed_tasks' => $tasks->where('status', 'Missed')->count(),
            'overdue_tasks' => $this->overdue($tasks, $today)->count(),
            'days_remaining' => max(0, (int) $today->diffInDays($end, false)),
            'total_sessions' => $sessions->count(),
            'completed_sessions' => $sessions->where('status', 'Completed')->count(),
            'pending_sessions' => $sessions->whereIn('status', ['Pending', 'In Progress'])->count(),
            'overload_warning' => $overload,
            'overload_message' => $overload
                ? "{$remainingMinutes} minutes of work remain but only {$available} minutes are available before the final review period."
                : null,
        ];
    }

    /** Tasks past their due date that are neither completed nor skipped. */
    public function overdue($tasks, Carbon $today)
    {
        return $tasks->filter(fn ($t) => $t->due_date
            && $t->due_date->copy()->startOfDay()->lt($today)
            && ! in_array($t->status, ['Completed', 'Skipped'], true));
    }
}
