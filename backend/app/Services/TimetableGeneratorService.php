<?php

namespace App\Services;

use App\Models\Exam;
use App\Models\Lesson;
use App\Models\StudySession;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class TimetableGeneratorService
{
    private ?\App\Models\User $slotUser = null;

    public function __construct(private FreeSlotFinderService $finder)
    {
    }

    public const DAY_START = '08:00:00';
    public const BREAK_MINUTES = 10;
    public const BUFFER_FACTOR = 0.85;
    public const MAX_CHUNK = 90;   // study sessions are 45-90 minutes
    public const MIN_CHUNK = 45;

    /** [label, days after completion, minutes] */
    private const REVISIONS = [
        ['Quick revision', 0, 20],
        ['Revision 1', 2, 30],
        ['Revision 2', 7, 30],
    ];

    /**
     * Generate (or regenerate) the study plan.
     * Completed / in-progress / missed / skipped sessions are preserved;
     * only future Pending sessions are replaced.
     */
    public function generate(Exam $exam, ?Carbon $today = null): array
    {
        $this->slotUser = $exam->user;
        $today = $this->day($today, $exam->user);

        return DB::transaction(function () use ($exam, $today) {
            $exam->load('lessons');

            StudySession::where('exam_id', $exam->id)
                ->where('status', 'Pending')
                ->whereDate('scheduled_date', '>=', $today->toDateString())
                ->delete();

            $load = $this->loadMap($exam);
            $created = 0;
            $planned = 0;

            foreach ($exam->lessons->where('status', 'Completed') as $lesson) {
                [$c, $m] = $this->placeRevisions($exam, $lesson, $load, $today);
                $created += $c;
                $planned += $m;
            }

            [$sc, $sm, $available, $unplaced] = $this->placeStudy($exam, $load, $today);
            [$fc, $fm, $revUnplaced] = $this->placeFinalRevision($exam, $load, $today);

            $created += $sc + $fc;
            $planned += $sm + $fm;

            $overload = $unplaced > 0;
            $message = null;
            if ($overload) {
                $message = "{$unplaced} minutes of study cannot fit before the final revision period. "
                    .'Increase daily study hours, move the study start date earlier, or reduce lesson time.';
            } elseif ($revUnplaced > 0) {
                $message = "Not all final revision fits ({$revUnplaced} minutes left over). Consider more daily hours or more final revision days.";
            }

            return [
                'sessions_created' => $created,
                'total_planned_minutes' => $planned,
                'available_minutes' => $available,
                'remaining_minutes' => $unplaced,
                'overload_warning' => $overload,
                'overload_message' => $message,
            ];
        });
    }

    /**
     * Quick revision (same day), Revision 1 (+2 days), Revision 2 (+7 days) for one completed lesson.
     * Never duplicates, never lands in the protected final revision period.
     */
    public function generateRevisions(Lesson $lesson, ?Carbon $today = null): int
    {
        $exam = $lesson->exam;
        $this->slotUser = $exam->user;
        $load = $this->loadMap($exam);

        return $this->placeRevisions($exam, $lesson, $load, $this->day($today, $exam->user))[0];
    }

    /** Free study minutes between today and the last normal study day (ignores existing load). */
    public function availableMinutes(Exam $exam, ?Carbon $today = null): int
    {
        return count($this->studyDays($exam, $this->day($today, $exam->user))) * $this->dayCap($exam, 1.0);
    }

    /** @return string[] Y-m-d dates on which normal study may be scheduled. */
    public function studyDays(Exam $exam, Carbon $today): array
    {
        $from = $this->maxDay($exam->study_start_date, $today);
        $last = $exam->exam_date->copy()->startOfDay()->subDays($exam->final_revision_days + 1);

        return $this->range($from, $last);
    }

    /** @return string[] Y-m-d dates protected for final revision. */
    public function revisionDays(Exam $exam, Carbon $today): array
    {
        $first = $exam->exam_date->copy()->startOfDay()->subDays($exam->final_revision_days);
        $from = $this->maxDay($this->maxDay($first, $exam->study_start_date), $today);
        $last = $exam->exam_date->copy()->startOfDay()->subDay();

        return $this->range($from, $last);
    }

    public function dayCap(Exam $exam, float $factor): int
    {
        return (int) floor($exam->daily_max_study_hours * 60 * $factor);
    }

    // ------------------------------------------------------------------ internals

    private function placeStudy(Exam $exam, array &$load, Carbon $today): array
    {
        $inProgress = StudySession::where('exam_id', $exam->id)
            ->where('status', 'In Progress')
            ->selectRaw('lesson_id, SUM(estimated_minutes) as minutes')
            ->groupBy('lesson_id')
            ->pluck('minutes', 'lesson_id');

        $needs = $this->ordered($exam->lessons->where('status', '!=', 'Completed'))
            ->map(fn (Lesson $l) => [
                'lesson' => $l,
                'remaining' => max(0, $l->estimated_minutes - $l->completed_minutes - (int) ($inProgress[$l->id] ?? 0)),
            ])
            ->filter(fn ($n) => $n['remaining'] > 0)
            ->values();

        $days = $this->studyDays($exam, $today);
        $needed = (int) $needs->sum('remaining');

        $availableFull = $this->freeMinutes($exam, $days, $load, 1.0);
        $availableBuffered = $this->freeMinutes($exam, $days, $load, self::BUFFER_FACTOR);

        // Leave ~15% buffer when everything fits; use full capacity only when it must.
        $factor = $needed <= $availableBuffered ? self::BUFFER_FACTOR : 1.0;
        $cap = $this->dayCap($exam, $factor);
        $maxChunk = max(15, min(self::MAX_CHUNK, $cap));

        $created = 0;
        $planned = 0;
        $unplaced = 0;
        $di = 0;

        foreach ($needs as $need) {
            /** @var Lesson $lesson */
            $lesson = $need['lesson'];
            $chunks = $this->split($need['remaining'], $maxChunk);
            $count = count($chunks);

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

                $title = 'Study: '.$lesson->title.($count > 1 ? ' ('.($i + 1).'/'.$count.')' : '');
                $type = str_contains(strtolower($lesson->title), 'paper') ? 'Past Paper' : 'Study';
                $this->commit($exam, $load, $lesson, $type, $title, $days[$di], $minutes, $slot);
                $created++;
                $planned += $minutes;
            }
        }

        return [$created, $planned, $availableFull, $unplaced];
    }

    private function placeFinalRevision(Exam $exam, array &$load, Carbon $today): array
    {
        $days = $this->revisionDays($exam, $today);
        if (! $days || $exam->lessons->isEmpty()) {
            return [0, 0, 0];
        }

        $cap = $this->dayCap($exam, 0.9);
        $lessons = $this->ordered($exam->lessons);
        $passes = [$lessons, $lessons->where('priority', 'High')];
        $created = 0;
        $planned = 0;
        $unplaced = 0;

        foreach ($passes as $pass => $set) {
            foreach ($set as $lesson) {
                $minutes = ['Easy' => 30, 'Medium' => 45, 'Difficult' => 60][$lesson->difficulty] ?? 45;
                $minutes = max(15, min($minutes, $lesson->estimated_minutes));
                $title = ($pass === 0 ? 'Final revision: ' : 'Final revision (2nd pass): ').$lesson->title;

                $exists = StudySession::where('exam_id', $exam->id)
                    ->where('lesson_id', $lesson->id)
                    ->where('type', 'Final Revision')
                    ->where('title', $title)
                    ->exists();
                if ($exists) {
                    continue;
                }

                // spread across the protected days: least-loaded day that still fits
                $best = null;
                foreach ($days as $d) {
                    $slot = $this->slot($load, $d, $minutes, $cap);
                    if ($slot && ($best === null || ($load['minutes'][$d] ?? 0) < ($load['minutes'][$best[0]] ?? 0))) {
                        $best = [$d, $slot];
                    }
                }

                if (! $best) {
                    if ($pass === 0) {
                        $unplaced += $minutes;
                    }
                    continue;
                }

                $this->commit($exam, $load, $lesson, 'Final Revision', $title, $best[0], $minutes, $best[1]);
                $created++;
                $planned += $minutes;
            }
        }

        return [$created, $planned, $unplaced];
    }

    private function placeRevisions(Exam $exam, Lesson $lesson, array &$load, Carbon $today): array
    {
        $base = ($lesson->completed_at ? Carbon::parse($lesson->completed_at) : $today)->copy()->startOfDay();
        $lastStudyDay = $exam->exam_date->copy()->startOfDay()->subDays($exam->final_revision_days + 1);
        $cap = $this->dayCap($exam, 1.0);
        $created = 0;
        $planned = 0;

        foreach (self::REVISIONS as [$label, $offset, $minutes]) {
            $title = $label.': '.$lesson->title;

            $exists = StudySession::where('exam_id', $exam->id)
                ->where('lesson_id', $lesson->id)
                ->where('title', $title)
                ->exists();
            if ($exists) {
                continue;
            }

            $day = $this->maxDay($base->copy()->addDays($offset), $today);
            while ($day->lte($lastStudyDay)) {
                $d = $day->toDateString();
                $slot = $this->slot($load, $d, $minutes, $cap);
                if ($slot) {
                    $this->commit($exam, $load, $lesson, 'Revision', $title, $d, $minutes, $slot);
                    $created++;
                    $planned += $minutes;
                    break;
                }
                $day->addDay();
            }
        }

        return [$created, $planned];
    }

    private function commit(Exam $exam, array &$load, ?Lesson $lesson, string $type, string $title, string $date, int $minutes, array $slot): void
    {
        StudySession::create([
            'exam_id' => $exam->id,
            'lesson_id' => $lesson?->id,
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

    /** Existing (non-cancelled) load per day so regeneration never exceeds the daily maximum. */
    private function loadMap(Exam $exam): array
    {
        $load = ['minutes' => [], 'end' => []];

        $sessions = StudySession::where('exam_id', $exam->id)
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

    private function freeMinutes(Exam $exam, array $days, array $load, float $factor): int
    {
        $cap = $this->dayCap($exam, $factor);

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

    /** High priority first; ties: harder lessons first; then the user's display order. */
    private function ordered(Collection $lessons): Collection
    {
        return $lessons->sort(fn (Lesson $a, Lesson $b) => [$b->priorityWeight(), $b->difficultyWeight(), $a->display_order, $a->id]
            <=> [$a->priorityWeight(), $a->difficultyWeight(), $b->display_order, $b->id])->values();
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
