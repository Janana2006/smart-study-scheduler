<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\SelfStudyLesson;
use App\Models\SelfStudyPlan;
use App\Support\TimeUtil;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Spreads the lessons of a self-study plan over the days from today to the end date, at the chosen hours per day.
 *
 * Same idea as the exam study plan: lessons in priority order, sessions of 25-90 minutes, about 15% spare time per day
 * when everything fits, slots taken from the user's real free time (never in sleep time, never over a fixed event or
 * other work, never in the past). Regenerating replaces only future Pending, unlocked sessions; completed, in-progress,
 * missed, rescheduled and locked sessions are kept.
 */
class SelfStudyPlanGenerator
{
    public const MAX_CHUNK = 90;
    public const BUFFER_FACTOR = 0.85;

    public function __construct(private FreeSlotFinderService $finder)
    {
    }

    /** @return array{sessions_created:int,total_planned_minutes:int,available_minutes:int,remaining_minutes:int,overload_warning:bool,overload_message:?string} */
    public function generate(SelfStudyPlan $plan): array
    {
        $user = $plan->user;
        $now = $this->finder->nowLocal($user);
        $today = Carbon::parse($now->toDateString());

        return DB::transaction(function () use ($plan, $user, $today) {
            CalendarEvent::where('self_study_plan_id', $plan->id)
                ->where('status', 'Pending')->where('is_locked', false)->where('generation_type', 'automatic')
                ->where('start_at', '>=', $today->copy()->startOfDay())
                ->delete();

            $plan->load('lessons');
            $days = $this->days($plan, $today);
            $load = $this->loadMap($plan);

            $needs = $plan->lessons->where('status', '!=', 'Completed')
                ->sort(fn (SelfStudyLesson $a, SelfStudyLesson $b) => [$b->priorityWeight(), $a->display_order, $a->id] <=> [$a->priorityWeight(), $b->display_order, $b->id])
                ->map(fn (SelfStudyLesson $l) => ['lesson' => $l, 'remaining' => max(0, $l->estimated_minutes - $l->completed_minutes - $this->inFlight($l))])
                ->filter(fn ($n) => $n['remaining'] > 0)->values();

            $needed = (int) $needs->sum('remaining');
            $daily = $plan->dailyMinutes();
            $availableFull = (int) collect($days)->sum(fn ($d) => max(0, $daily - ($load[$d] ?? 0)));
            $availableBuffered = (int) collect($days)->sum(fn ($d) => max(0, (int) floor($daily * self::BUFFER_FACTOR) - ($load[$d] ?? 0)));

            // keep ~15% spare time when everything fits; use the full day only when it must
            $cap = $needed <= $availableBuffered ? (int) floor($daily * self::BUFFER_FACTOR) : $daily;
            $maxChunk = max(15, min(self::MAX_CHUNK, $cap));

            $created = 0;
            $planned = 0;
            $unplaced = 0;
            $di = 0;

            foreach ($needs as $need) {
                /** @var SelfStudyLesson $lesson */
                $lesson = $need['lesson'];
                $chunks = $this->split($need['remaining'], $maxChunk);

                foreach ($chunks as $i => $minutes) {
                    $slot = null;
                    while ($di < count($days)) {
                        $slot = $this->slot($user, $load, $days[$di], $minutes, $cap);
                        if ($slot) {
                            break;
                        }
                        $di++;
                    }
                    if (! $slot) {
                        $unplaced += $minutes;
                        continue;
                    }

                    $date = $days[$di];
                    CalendarEvent::create([
                        'user_id' => $user->id, 'event_type' => 'self_study',
                        'title' => 'Self study: '.$lesson->title.(count($chunks) > 1 ? ' ('.($i + 1).'/'.count($chunks).')' : ''),
                        'category' => $plan->category, 'is_fixed' => false, 'is_locked' => false,
                        'source_type' => 'manual', 'source_id' => null,
                        'self_study_plan_id' => $plan->id, 'self_study_lesson_id' => $lesson->id,
                        'status' => 'Pending', 'priority' => $plan->priority, 'generation_type' => 'automatic',
                        'estimated_minutes' => $minutes, 'completed_minutes' => 0,
                        'start_at' => Carbon::parse($date.' '.TimeUtil::fromMinutes($slot[0])),
                        'end_at' => Carbon::parse($date.' '.TimeUtil::fromMinutes($slot[1])),
                    ]);
                    $load[$date] = ($load[$date] ?? 0) + $minutes;
                    $created++;
                    $planned += $minutes;
                }
            }

            $message = null;
            if ($unplaced > 0) {
                $message = "{$unplaced} minutes of study cannot fit before the end date at {$plan->daily_hours} hours a day. "
                    .'Increase the hours per day, extend the end date, or shorten a lesson.';
            }

            return [
                'sessions_created' => $created, 'total_planned_minutes' => $planned, 'available_minutes' => $availableFull,
                'remaining_minutes' => $unplaced, 'overload_warning' => $unplaced > 0, 'overload_message' => $message,
            ];
        });
    }

    /** @return string[] days (Y-m-d) from today (or the start date) to the end date */
    private function days(SelfStudyPlan $plan, Carbon $today): array
    {
        $from = $plan->start_date->gt($today) ? $plan->start_date->copy() : $today->copy();
        $days = [];
        for ($d = $from->startOfDay(); $d->lte($plan->end_date); $d->addDay()) {
            $days[] = $d->toDateString();
        }

        return $days;
    }

    /** Minutes this plan already has on each day (kept sessions), so the hours-per-day limit holds. @return array<string,int> */
    private function loadMap(SelfStudyPlan $plan): array
    {
        $load = [];
        foreach (CalendarEvent::where('self_study_plan_id', $plan->id)->whereIn('status', ['Pending', 'In Progress', 'Completed'])->get() as $e) {
            $d = $e->start_at->toDateString();
            $load[$d] = ($load[$d] ?? 0) + $e->plannedMinutes();
        }

        return $load;
    }

    /** Minutes of a lesson that are already planned in sessions that regeneration keeps (in progress, or locked). */
    private function inFlight(SelfStudyLesson $lesson): int
    {
        return (int) CalendarEvent::where('self_study_lesson_id', $lesson->id)
            ->where(fn ($q) => $q->where('status', 'In Progress')->orWhere(fn ($q) => $q->where('status', 'Pending')->where('is_locked', true)))
            ->get()->sum(fn (CalendarEvent $e) => $e->plannedMinutes());
    }

    private function slot(\App\Models\User $user, array $load, string $date, int $minutes, int $cap): ?array
    {
        if (($load[$date] ?? 0) + $minutes > $cap) {
            return null;
        }
        $earliest = $this->finder->earliestForGeneration($user, $date);
        if ($earliest === null) {
            return null; // that day is already over
        }

        return $this->finder->findSlot($user, $date, $minutes, ['preferred_start' => 480, 'earliest' => $earliest, 'latest' => 1410]);
    }

    /** @return int[] */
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
}
