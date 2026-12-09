<?php

namespace App\Services;

use App\Models\Exam;
use Carbon\Carbon;

class ProgressCalculationService
{
    public function __construct(private TimetableGeneratorService $generator)
    {
    }

    /** Every value is calculated from database records; nothing is hardcoded. */
    public function calculate(Exam $exam, ?Carbon $today = null): array
    {
        $today = ($today ?? Carbon::today())->copy()->startOfDay();
        $exam->loadMissing(['lessons', 'studySessions']);

        $lessons = $exam->lessons;
        $sessions = $exam->studySessions->where('status', '!=', 'Rescheduled');

        $totalMinutes = (int) $lessons->sum('estimated_minutes');
        $doneMinutes = (int) $lessons->sum(fn ($l) => min($l->completed_minutes, $l->estimated_minutes));
        $actual = $totalMinutes > 0 ? $doneMinutes / $totalMinutes * 100 : 0.0;

        $start = $exam->study_start_date->copy()->startOfDay();
        $end = $exam->exam_date->copy()->startOfDay();
        $totalDays = max(1, (int) $start->diffInDays($end, false));
        $elapsed = min($totalDays, max(0, (int) $start->diffInDays($today, false)));
        $expected = $elapsed / $totalDays * 100;

        $difference = $actual - $expected;
        $status = null; // no lessons yet -> nothing to judge
        if ($lessons->isNotEmpty()) {
            $status = $difference > 5 ? 'Ahead' : ($difference < -5 ? 'Behind' : 'On Track');
        }

        $remainingMinutes = max(0, $totalMinutes - $doneMinutes);
        $available = $this->generator->availableMinutes($exam, $today);
        $overload = $remainingMinutes > $available;

        return [
            'actual_progress' => round($actual, 1),
            'expected_progress' => round($expected, 1),
            'progress_difference' => round($difference, 1),
            'progress_status' => $status,
            'total_estimated_minutes' => $totalMinutes,
            'completed_minutes' => $doneMinutes,
            'remaining_minutes' => $remainingMinutes,
            'total_lessons' => $lessons->count(),
            'completed_lessons' => $lessons->where('status', 'Completed')->count(),
            'remaining_lessons' => $lessons->where('status', '!=', 'Completed')->count(),
            'days_remaining' => max(0, (int) $today->diffInDays($end, false)),
            'total_sessions' => $sessions->count(),
            'completed_sessions' => $sessions->where('status', 'Completed')->count(),
            'pending_sessions' => $sessions->whereIn('status', ['Pending', 'In Progress'])->count(),
            'missed_sessions' => $sessions->where('status', 'Missed')->count(),
            'overload_warning' => $overload,
            'overload_message' => $overload
                ? "{$remainingMinutes} minutes of lessons remain but only {$available} minutes of study time are available before final revision."
                : null,
        ];
    }
}
