<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\SelfStudyLesson;
use App\Models\SelfStudyPlan;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Self-study plans: "Master Java in 2 months", an end date, hours per day and the lessons inside it.
 *
 * Like an exam plan, the system turns the lessons into study sessions spread over the days up to the end date.
 * Each session is one calendar_events row (event_type = self_study, generation_type = automatic) pointing at its plan
 * and lesson, so it shows in the Timetable (AUTO) and in the Calendar, and completing it moves the lesson's progress.
 */
class SelfStudyPlanService
{
    public function __construct(private SelfStudyPlanGenerator $generator, private FreeSlotFinderService $finder)
    {
    }

    public function find(User $user, int $id): SelfStudyPlan
    {
        return SelfStudyPlan::where('user_id', $user->id)->findOrFail($id);
    }

    public function findLesson(SelfStudyPlan $plan, int $id): SelfStudyLesson
    {
        return $plan->lessons()->findOrFail($id);
    }

    /** @return array<int, array<string, mixed>> */
    public function list(User $user): array
    {
        return SelfStudyPlan::where('user_id', $user->id)->where('status', '!=', 'Archived')->with('lessons')->orderBy('end_date')->orderBy('id')->get()
            ->map(fn (SelfStudyPlan $p) => $this->present($p))->all();
    }

    // ------------------------------------------------------------------ plans

    /** @param array<string, mixed> $d */
    public function create(User $user, array $d): array
    {
        $today = $this->today($user);
        $start = $d['start_date'] ?? $today;
        $this->assertDates($start, $d['end_date'], $today);

        $plan = SelfStudyPlan::create([
            'user_id' => $user->id, 'name' => $d['name'], 'description' => $d['description'] ?? null,
            'category' => $d['category'] ?? 'General learning', 'priority' => $d['priority'] ?? 'Medium',
            'start_date' => $start, 'end_date' => $d['end_date'], 'daily_hours' => $d['daily_hours'],
        ]);

        return ['plan' => $this->present($plan->load('lessons')), 'generation' => $this->generator->generate($plan), 'message' => 'Study plan created. Add the lessons you want to cover.'];
    }

    /** @param array<string, mixed> $d */
    public function update(User $user, SelfStudyPlan $plan, array $d): array
    {
        $start = $d['start_date'] ?? $plan->start_date->toDateString();
        $end = $d['end_date'] ?? $plan->end_date->toDateString();
        $changesDates = isset($d['start_date']) || isset($d['end_date']);
        $this->assertDates($start, $end, $changesDates ? $this->today($user) : '0000-00-00');

        $plan->update(array_filter([
            'name' => $d['name'] ?? null, 'category' => $d['category'] ?? null, 'priority' => $d['priority'] ?? null,
            'start_date' => $start, 'end_date' => $end, 'daily_hours' => $d['daily_hours'] ?? null,
            'status' => $d['status'] ?? null,
        ], fn ($v) => $v !== null) + (array_key_exists('description', $d) ? ['description' => $d['description']] : []));

        $generation = $this->generator->generate($plan->refresh()); // the schedule follows the new dates / hours

        return ['plan' => $this->present($plan->load('lessons')), 'generation' => $generation, 'message' => 'Plan saved and the schedule updated.'];
    }

    /** Deletes the plan and its open sessions; completed sessions stay as history without the plan link. */
    public function delete(SelfStudyPlan $plan): void
    {
        DB::transaction(function () use ($plan) {
            CalendarEvent::where('self_study_plan_id', $plan->id)->whereIn('status', ['Pending', 'In Progress', 'Missed'])->delete();
            CalendarEvent::where('self_study_plan_id', $plan->id)->update(['self_study_plan_id' => null, 'self_study_lesson_id' => null]);
            $plan->delete(); // lessons go with it
        });
    }

    public function regenerate(SelfStudyPlan $plan): array
    {
        return ['plan' => $this->present($plan->load('lessons')), 'generation' => $this->generator->generate($plan), 'message' => 'Study plan regenerated.'];
    }

    // ------------------------------------------------------------------ lessons

    /** @param array<string, mixed> $d */
    public function addLesson(SelfStudyPlan $plan, array $d): array
    {
        $lesson = $plan->lessons()->create([
            'title' => $d['title'], 'description' => $d['description'] ?? null, 'estimated_minutes' => $d['estimated_minutes'],
            'priority' => $d['priority'] ?? 'Medium', 'display_order' => (int) $plan->lessons()->max('display_order') + 1,
        ]);

        return $this->afterLessonChange($plan, $lesson, 'Lesson added and the schedule updated.');
    }

    /** @param array<string, mixed> $d */
    public function updateLesson(SelfStudyPlan $plan, SelfStudyLesson $lesson, array $d): array
    {
        $lesson->fill(array_intersect_key($d, array_flip(['title', 'description', 'estimated_minutes', 'priority'])));
        $lesson->syncStatus(); // a shorter lesson may now be complete
        $lesson->save();

        return $this->afterLessonChange($plan, $lesson, 'Lesson saved and the schedule updated.');
    }

    /** Open sessions of the lesson are removed; completed ones stay as history. */
    public function deleteLesson(SelfStudyPlan $plan, SelfStudyLesson $lesson): array
    {
        DB::transaction(function () use ($lesson) {
            CalendarEvent::where('self_study_lesson_id', $lesson->id)->whereIn('status', ['Pending', 'In Progress', 'Missed'])->delete();
            CalendarEvent::where('self_study_lesson_id', $lesson->id)->update(['self_study_lesson_id' => null]);
            $lesson->delete();
        });

        return ['plan' => $this->present($plan->refresh()->load('lessons')), 'generation' => $this->generator->generate($plan), 'message' => 'Lesson deleted and the schedule updated.'];
    }

    private function afterLessonChange(SelfStudyPlan $plan, SelfStudyLesson $lesson, string $message): array
    {
        $generation = $this->generator->generate($plan->refresh());

        return ['plan' => $this->present($plan->load('lessons')), 'lesson' => $this->presentLesson($lesson->refresh()), 'generation' => $generation, 'message' => $message];
    }

    // ------------------------------------------------------------------ presenting

    /** @return array<string, mixed> */
    public function present(SelfStudyPlan $plan): array
    {
        $plan->loadMissing('lessons');
        $today = Carbon::parse($this->today($plan->user));
        $p = $this->progress($plan, $today);

        $sessions = CalendarEvent::where('self_study_plan_id', $plan->id)->whereNotIn('status', ['Rescheduled', 'Cancelled'])->get();
        $next = $sessions->whereIn('status', ['Pending', 'In Progress'])->sortBy('start_at')->first();

        return [
            'id' => $plan->id, 'name' => $plan->name, 'description' => $plan->description, 'category' => $plan->category,
            'priority' => $plan->priority, 'start_date' => $plan->start_date->toDateString(), 'end_date' => $plan->end_date->toDateString(),
            'daily_hours' => $plan->daily_hours, 'status' => $p['status'], 'archived' => $plan->status === 'Archived',
            'days_remaining' => max(0, (int) $today->diffInDays($plan->end_date, false)),
            'lessons_total' => $plan->lessons->count(),
            'lessons_completed' => $plan->lessons->where('status', 'Completed')->count(),
            'sessions_total' => $sessions->count(),
            'sessions_pending' => $sessions->whereIn('status', ['Pending', 'In Progress'])->count(),
            'sessions_completed' => $sessions->where('status', 'Completed')->count(),
            'sessions_missed' => $sessions->where('status', 'Missed')->count(),
            'next_session' => $next ? ['id' => $next->id, 'title' => $next->title, 'date' => $next->start_at->toDateString(), 'start_time' => $next->start_at->format('H:i'), 'end_time' => $next->end_at->format('H:i')] : null,
            'lessons' => $plan->lessons->map(fn (SelfStudyLesson $l) => $this->presentLesson($l))->all(),
        ] + $p;
    }

    /** @return array<string, mixed> */
    public function presentLesson(SelfStudyLesson $l): array
    {
        $sessions = CalendarEvent::where('self_study_lesson_id', $l->id)->whereNotIn('status', ['Rescheduled', 'Cancelled'])->get();
        $done = min($l->estimated_minutes, $l->completed_minutes);

        return [
            'id' => $l->id, 'plan_id' => $l->plan_id, 'title' => $l->title, 'description' => $l->description,
            'estimated_minutes' => $l->estimated_minutes, 'completed_minutes' => $done, 'remaining_minutes' => max(0, $l->estimated_minutes - $done),
            'progress_percent' => $l->estimated_minutes > 0 ? round($done / $l->estimated_minutes * 100, 1) : 0.0,
            'priority' => $l->priority, 'status' => $l->status, 'display_order' => $l->display_order,
            'completed_at' => $l->completed_at?->format('Y-m-d H:i'),
            'sessions_total' => $sessions->count(), 'sessions_completed' => $sessions->where('status', 'Completed')->count(),
        ];
    }

    /**
     * Progress, how it compares with the calendar, and whether the lessons fit before the end date.
     *
     * @return array<string, mixed>
     */
    public function progress(SelfStudyPlan $plan, Carbon $today): array
    {
        $plan->loadMissing('lessons');
        $total = (int) $plan->lessons->sum('estimated_minutes');
        $done = (int) $plan->lessons->sum(fn (SelfStudyLesson $l) => min($l->estimated_minutes, $l->completed_minutes));
        $remaining = max(0, $total - $done);
        $actual = $total > 0 ? round($done / $total * 100, 1) : 0.0;

        $days = max(1, (int) $plan->start_date->diffInDays($plan->end_date) + 1);
        $elapsed = $today->lt($plan->start_date) ? 0 : min($days, (int) $plan->start_date->diffInDays($today) + 1);
        $expected = round($elapsed / $days * 100, 1);
        $diff = round($actual - $expected, 1);

        $allDone = $total > 0 && $remaining === 0;
        $status = $plan->status === 'Archived' ? 'Archived' : ($allDone ? 'Completed' : 'Active');
        $progressStatus = $total === 0 ? null : ($allDone ? 'Completed' : ($diff >= 5 ? 'Ahead' : ($diff <= -5 ? 'Behind' : 'On Track')));

        // can the remaining work fit into the days left at the chosen hours per day?
        $firstDay = $today->gt($plan->start_date) ? $today : $plan->start_date;
        $daysLeft = $plan->end_date->lt($firstDay) ? 0 : (int) $firstDay->diffInDays($plan->end_date) + 1;
        $capacity = $daysLeft * $plan->dailyMinutes();
        $overload = $remaining > $capacity;
        $needed = $daysLeft > 0 ? round($remaining / $daysLeft / 60, 1) : null;

        return [
            'status' => $status,
            'total_minutes' => $total, 'completed_minutes' => $done, 'remaining_minutes' => $remaining,
            'actual_progress' => $actual, 'expected_progress' => $expected, 'progress_difference' => $diff, 'progress_status' => $progressStatus,
            'available_minutes' => $capacity, 'days_left' => $daysLeft,
            'overload_warning' => $overload,
            'overload_message' => $overload
                ? ($daysLeft === 0
                    ? 'The end date has passed. Extend the end date to schedule the remaining lessons.'
                    : "The remaining lessons need about {$needed} hours a day, more than the {$plan->daily_hours} hours you chose. Increase the hours per day or extend the end date.")
                : null,
        ];
    }

    private function today(User $user): string
    {
        return $this->finder->nowLocal($user)->toDateString();
    }

    private function assertDates(string $start, string $end, string $today): void
    {
        if ($end < $start) {
            throw ValidationException::withMessages(['end_date' => ['The end date must be on or after the start date.']]);
        }
        if ($end < $today) {
            throw ValidationException::withMessages(['end_date' => ['The end date cannot be in the past.']]);
        }
    }
}
