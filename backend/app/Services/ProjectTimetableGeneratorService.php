<?php

namespace App\Services;

use App\Models\Project;
use App\Models\ProjectSession;
use App\Models\ProjectTask;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class ProjectTimetableGeneratorService
{
    private ?\App\Models\User $slotUser = null;

    public function __construct(private FreeSlotFinderService $finder)
    {
    }

    public const DAY_START = '08:00:00';
    public const BREAK_MINUTES = 10;
    public const BUFFER_FACTOR = 0.85;
    public const MAX_CHUNK = 90; // work sessions are 45-90 minutes

    /**
     * Generate (or regenerate) the project plan.
     * Completed / in-progress / missed / skipped sessions are preserved; only future Pending sessions are replaced.
     * Tasks marked Missed are not planned until they are rescheduled.
     */
    public function generate(Project $project, ?Carbon $today = null): array
    {
        $this->slotUser = $project->user;
        $today = $this->day($today, $project->user);

        return DB::transaction(function () use ($project, $today) {
            $project->load('tasks');

            ProjectSession::where('project_id', $project->id)
                ->where('status', 'Pending')
                ->whereDate('scheduled_date', '>=', $today->toDateString())
                ->delete();

            $load = $this->loadMap($project);

            [$created, $planned, $available, $unplaced, $late] = $this->placeWork($project, $load, $today);
            [$fc, $fm] = $this->placeFinalDays($project, $load, $today);

            $message = null;
            if ($unplaced > 0) {
                $message = "{$unplaced} minutes of work cannot fit before the final review period. "
                    .'Increase daily target hours, move the start date earlier, extend the deadline, or trim tasks.';
            } elseif ($late > 0) {
                $message = "{$late} task(s) are scheduled after their due date.";
            }

            return [
                'sessions_created' => $created + $fc,
                'total_planned_minutes' => $planned + $fm,
                'available_minutes' => $available,
                'remaining_minutes' => $unplaced,
                'overload_warning' => $unplaced > 0,
                'overload_message' => $message,
                'late_tasks' => $late,
            ];
        });
    }

    /** Capacity of the normal work window (ignores existing load). */
    public function availableMinutes(Project $project, ?Carbon $today = null): int
    {
        return count($this->workDays($project, $this->day($today, $project->user))) * $this->dayCap($project, 1.0);
    }

    /** @return string[] days on which normal task work may be scheduled. */
    public function workDays(Project $project, Carbon $today): array
    {
        $from = $this->maxDay($project->start_date, $today);
        $last = $project->deadline->copy()->startOfDay()->subDays($project->final_review_days);

        return $this->range($from, $last);
    }

    /** @return string[] protected days: the final N days up to and including the deadline. */
    public function protectedDays(Project $project, Carbon $today): array
    {
        $first = $project->deadline->copy()->startOfDay()->subDays($project->final_review_days - 1);
        $from = $this->maxDay($this->maxDay($first, $project->start_date), $today);

        return $this->range($from, $project->deadline->copy()->startOfDay());
    }

    public function dayCap(Project $project, float $factor): int
    {
        return (int) floor($project->daily_target_hours * 60 * $factor);
    }

    // ------------------------------------------------------------------ internals

    private function placeWork(Project $project, array &$load, Carbon $today): array
    {
        $inProgress = ProjectSession::where('project_id', $project->id)
            ->where('status', 'In Progress')
            ->selectRaw('project_task_id, SUM(estimated_minutes) as minutes')
            ->groupBy('project_task_id')
            ->pluck('minutes', 'project_task_id');

        $needs = $this->ordered($project->tasks->whereIn('status', ['Not started', 'In progress']))
            ->map(fn (ProjectTask $t) => [
                'task' => $t,
                'remaining' => max(0, $t->estimated_minutes - $t->completed_minutes - (int) ($inProgress[$t->id] ?? 0)),
            ])
            ->filter(fn ($n) => $n['remaining'] > 0)
            ->values();

        $days = $this->workDays($project, $today);
        $needed = (int) $needs->sum('remaining');

        $availableFull = $this->freeMinutes($project, $days, $load, 1.0);
        $availableBuffered = $this->freeMinutes($project, $days, $load, self::BUFFER_FACTOR);

        // keep ~15% buffer when everything fits; use full capacity only when it must
        $factor = $needed <= $availableBuffered ? self::BUFFER_FACTOR : 1.0;
        $cap = $this->dayCap($project, $factor);
        $maxChunk = max(15, min(self::MAX_CHUNK, $cap));

        $created = 0;
        $planned = 0;
        $unplaced = 0;
        $late = 0;
        $di = 0;

        foreach ($needs as $need) {
            /** @var ProjectTask $task */
            $task = $need['task'];
            $chunks = $this->split($need['remaining'], $maxChunk);
            $count = count($chunks);
            $lastDate = null;

            foreach ($chunks as $i => $minutes) {
                $slot = null;
                while ($di < count($days)) {
                    $slot = $this->slot($load, $days[$di], $minutes, $cap);
                    if ($slot) {
                        break;
                    }
                    $di++;
                }

                if (! $slot) {
                    $unplaced += $minutes;
                    continue;
                }

                $title = 'Work: '.$task->title.($count > 1 ? ' ('.($i + 1).'/'.$count.')' : '');
                $this->commit($project, $load, $task, 'Work', $title, $days[$di], $minutes, $slot);
                $lastDate = $days[$di];
                $created++;
                $planned += $minutes;
            }

            if ($lastDate && $task->due_date && $lastDate > $task->due_date->toDateString()) {
                $late++;
            }
        }

        return [$created, $planned, $availableFull, $unplaced, $late];
    }

    /** Final Review sessions on the protected days; Submission Prep on the deadline day. */
    private function placeFinalDays(Project $project, array &$load, Carbon $today): array
    {
        $days = $this->protectedDays($project, $today);
        $cap = $this->dayCap($project, 1.0);
        $deadline = $project->deadline->toDateString();
        $created = 0;
        $planned = 0;

        foreach ($days as $d) {
            $plan = [];
            if ($d !== $deadline || $project->final_review_days === 1) {
                $plan[] = ['Final Review', 'Final review: '.$project->name, min(60, $cap)];
            }
            if ($d === $deadline) {
                $plan[] = ['Submission Prep', 'Submission preparation: '.$project->name, min(45, $cap)];
            }

            foreach ($plan as [$type, $title, $minutes]) {
                $exists = ProjectSession::where('project_id', $project->id)
                    ->where('type', $type)
                    ->whereDate('scheduled_date', $d)
                    ->exists();
                $slot = $minutes >= 15 ? $this->slot($load, $d, $minutes, $cap) : null;
                if ($exists || ! $slot) {
                    continue;
                }

                $this->commit($project, $load, null, $type, $title, $d, $minutes, $slot);
                $created++;
                $planned += $minutes;
            }
        }

        return [$created, $planned];
    }

    private function commit(Project $project, array &$load, ?ProjectTask $task, string $type, string $title, string $date, int $minutes, array $slot): void
    {
        ProjectSession::create([
            'project_id' => $project->id,
            'project_task_id' => $task?->id,
            'type' => $type,
            'title' => $title,
            'scheduled_date' => $date,
            'start_time' => $slot[0],
            'end_time' => $slot[1],
            'estimated_minutes' => $minutes,
            'status' => 'Pending',
        ]);

        $load['minutes'][$date] = ($load['minutes'][$date] ?? 0) + $minutes;
        if (! isset($load['end'][$date]) || $slot[1] > $load['end'][$date]) {
            $load['end'][$date] = $slot[1];
        }
    }

    /**
     * First free slot of the day, from the user's free time: never in the sleep window, never over a fixed
     * event or another session (exam and project sessions share one timeline), always with breaks kept.
     * Mornings after 08:00 are preferred; earlier free time is used only when the day is otherwise full.
     */
    private function slot(array $load, string $date, int $minutes, int $cap): ?array
    {
        if (($load['minutes'][$date] ?? 0) + $minutes > $cap || ! $this->slotUser) {
            return null;
        }

        // Never plan in the past: today's slots start no earlier than the current time (user's timezone).
        $earliest = $this->finder->earliestForGeneration($this->slotUser, $date);
        if ($earliest === null) {
            return null;
        }

        $found = $this->finder->findSlot($this->slotUser, $date, $minutes, ['preferred_start' => 480, 'earliest' => $earliest, 'latest' => 1410]);

        return $found ? [\App\Support\TimeUtil::toTimeColumn($found[0]), \App\Support\TimeUtil::toTimeColumn($found[1])] : null;
    }

    private function loadMap(Project $project): array
    {
        $load = ['minutes' => [], 'end' => []];

        $sessions = ProjectSession::where('project_id', $project->id)
            ->whereIn('status', ['Pending', 'In Progress', 'Completed'])
            ->get();

        foreach ($sessions as $s) {
            $d = $s->scheduled_date->toDateString();
            $load['minutes'][$d] = ($load['minutes'][$d] ?? 0) + $s->estimated_minutes;
            if (! isset($load['end'][$d]) || $s->end_time > $load['end'][$d]) {
                $load['end'][$d] = $s->end_time;
            }
        }

        return $load;
    }

    private function freeMinutes(Project $project, array $days, array $load, float $factor): int
    {
        $cap = $this->dayCap($project, $factor);

        return (int) collect($days)->sum(fn ($d) => max(0, $cap - ($load['minutes'][$d] ?? 0)));
    }

    private function split(int $minutes, int $max): array
    {
        $n = max(1, (int) ceil($minutes / $max));
        $base = intdiv($minutes, $n);
        $rem = $minutes - $base * $n;

        $chunks = [];
        for ($i = 0; $i < $n; $i++) {
            $chunks[] = $base + ($i < $rem ? 1 : 0);
        }

        return $chunks;
    }

    /** High priority first; ties: larger tasks first; then earlier due date; then the user's order. */
    private function ordered(Collection $tasks): Collection
    {
        $due = fn (ProjectTask $t) => $t->due_date?->timestamp ?? PHP_INT_MAX;

        return $tasks->sort(fn (ProjectTask $a, ProjectTask $b) => [$b->priorityWeight(), $b->estimated_minutes, $due($a), $a->display_order, $a->id]
            <=> [$a->priorityWeight(), $a->estimated_minutes, $due($b), $b->display_order, $b->id])->values();
    }

    /** Midnight of the given day, or of today in the user's own timezone (not the server's) when none is given. */
    private function day(?Carbon $d, ?\App\Models\User $user = null): Carbon
    {
        if ($d === null && $user) {
            $d = Carbon::parse($this->finder->nowLocal($user)->toDateString());
        }

        return ($d ?? Carbon::today())->copy()->startOfDay();
    }

    private function maxDay(Carbon $a, Carbon $b): Carbon
    {
        $a = $a->copy()->startOfDay();
        $b = $b->copy()->startOfDay();

        return $a->gte($b) ? $a : $b;
    }

    private function range(Carbon $from, Carbon $to): array
    {
        $days = [];
        for ($d = $from->copy(); $d->lte($to); $d->addDay()) {
            $days[] = $d->toDateString();
        }

        return $days;
    }
}
