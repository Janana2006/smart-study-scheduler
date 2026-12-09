<?php

namespace App\Services;

use App\Models\User;
use App\Support\TimeUtil;
use Carbon\Carbon;

/**
 * Daily workload metrics.
 *
 *  daily_available_minutes   awake minutes (24h minus sleep)
 *  daily_fixed_event_minutes minutes taken by fixed events (lectures, appointments, jobs, exams ...)
 *  daily_planned_minutes     work planned that day (sessions + manual work events)
 *  daily_free_minutes        available - fixed - planned (never negative)
 *  capacity_minutes          the most work that fits: min(daily max hours, available - fixed - breaks around fixed events)
 *  daily_remaining_capacity  capacity - planned (negative when overloaded)
 *  workload_percentage       planned / capacity
 *  daily_status              Balanced <= 70%, Almost full <= 90%, Full <= 100%, Overloaded above that
 */
class DailyWorkloadService
{
    public function __construct(private FreeSlotFinderService $finder)
    {
    }

    public function forDay(User $user, string $date, array $exclude = []): array
    {
        $items = $this->finder->busyItems($user, $date, $exclude);
        $sleep = $this->finder->sleepIntervals($user);
        $available = $this->finder->awakeMinutes($user);

        $fixed = [];
        $planned = 0;
        $fixedCount = 0;
        foreach ($items as $i) {
            if ($i['work']) {
                $planned += $i['end'] - $i['start'];
            } else {
                $fixedCount++;
                $fixed[] = [$i['start'], $i['end']];
            }
        }

        // only time outside the sleep window counts as "fixed event minutes"
        $fixedMinutes = 0;
        foreach (TimeUtil::merge($fixed) as [$s, $e]) {
            $fixedMinutes += ($e - $s) - $this->overlapWith($sleep, $s, $e);
        }

        $dailyMax = (int) round($user->schedulingSettings()['daily_max_work_hours'] * 60);
        $breaks = $fixedCount * 2 * (int) config('scheduling.fixed_event_break_minutes');
        $capacity = max(0, min($dailyMax, $available - $fixedMinutes - $breaks));

        $ratio = $capacity > 0 ? $planned / $capacity : ($planned > 0 ? 2.0 : 0.0);
        $status = match (true) {
            $ratio > 1.0 => 'Overloaded',
            $ratio > (float) config('scheduling.almost_full_max') => 'Full',
            $ratio > (float) config('scheduling.balanced_max') => 'Almost full',
            default => 'Balanced',
        };

        return [
            'date' => $date,
            'daily_available_minutes' => $available,
            'daily_fixed_event_minutes' => $fixedMinutes,
            'daily_planned_minutes' => $planned,
            'daily_free_minutes' => max(0, $available - $fixedMinutes - $planned),
            'capacity_minutes' => $capacity,
            'daily_remaining_capacity' => $capacity - $planned,
            'workload_percentage' => $capacity > 0 ? round($planned / $capacity * 100, 1) : ($planned > 0 ? 100.0 : 0.0),
            'daily_status' => $status,
            'is_overloaded' => $status === 'Overloaded',
        ];
    }

    /** @return array<int, array<string, mixed>> */
    public function forRange(User $user, string $from, string $to): array
    {
        $out = [];
        for ($d = Carbon::parse($from); $d->toDateString() <= $to; $d->addDay()) {
            $out[] = $this->forDay($user, $d->toDateString());
        }

        return $out;
    }

    private function overlapWith(array $intervals, int $s, int $e): int
    {
        $total = 0;
        foreach ($intervals as [$a, $b]) {
            $total += max(0, min($e, $b) - max($s, $a));
        }

        return $total;
    }
}
