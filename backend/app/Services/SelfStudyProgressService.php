<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\SelfStudyLog;
use App\Models\SelfStudyPlan;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Collection;

/**
 * Self-study progress, worked out from the database like exam and project progress (nothing is stored or hardcoded).
 *
 * Overall progress counts the lessons of every study plan plus the single sessions. "Expected by today" is what the
 * plans and the sessions say should be done by now: each plan's share of elapsed days, and single sessions whose time
 * has already passed. The status compares the two: Ahead / On Track / Behind (more than 5 points apart).
 */
class SelfStudyProgressService
{
    public function __construct(private SelfStudyPlanService $plans, private FreeSlotFinderService $finder)
    {
    }

    /** @return array<string, mixed> */
    public function overall(User $user): array
    {
        $now = $this->finder->nowLocal($user);
        $today = Carbon::parse($now->toDateString());

        $planModels = SelfStudyPlan::where('user_id', $user->id)->where('status', '!=', 'Archived')->with('lessons')->orderBy('end_date')->get();
        $plans = $planModels->map(fn (SelfStudyPlan $p) => $this->plans->present($p));

        $sessions = $this->sessions($user);
        $singles = $sessions->whereNull('self_study_plan_id');

        // minutes: plan lessons + single sessions
        $total = (int) $plans->sum('total_minutes') + (int) $singles->sum(fn (CalendarEvent $e) => $e->plannedMinutes());
        $done = (int) $plans->sum('completed_minutes') + (int) $singles->where('status', 'Completed')->sum(fn (CalendarEvent $e) => $e->plannedMinutes());
        $nowStamp = $now->format('Y-m-d H:i');
        $expectedMinutes = (float) $plans->sum(fn ($p) => $p['total_minutes'] * $p['expected_progress'] / 100)
            + (float) $singles->filter(fn (CalendarEvent $e) => $e->end_at->format('Y-m-d H:i') <= $nowStamp)->sum(fn (CalendarEvent $e) => $e->plannedMinutes());

        $actual = $total > 0 ? $done / $total * 100 : 0.0;
        $expected = $total > 0 ? min(100, $expectedMinutes / $total * 100) : 0.0;
        $diff = $actual - $expected;
        $remaining = max(0, $total - $done);
        $status = $total === 0 ? null : ($remaining === 0 ? 'Completed' : ($diff > 5 ? 'Ahead' : ($diff < -5 ? 'Behind' : 'On Track')));

        $weekFrom = $now->copy()->startOfWeek()->toDateString();
        $weekTo = $now->copy()->endOfWeek()->toDateString();
        $week = $sessions->filter(fn (CalendarEvent $e) => $e->start_at->toDateString() >= $weekFrom && $e->start_at->toDateString() <= $weekTo);

        return [
            'actual_progress' => round($actual, 1),
            'expected_progress' => round($expected, 1),
            'progress_difference' => round($diff, 1),
            'progress_status' => $status,
            'total_minutes' => $total,
            'completed_minutes' => $done,
            'remaining_minutes' => $remaining,
            'plans_total' => $plans->count(),
            'plans_completed' => $plans->where('status', 'Completed')->count(),
            'plans_active' => $plans->where('status', 'Active')->count(),
            'lessons_total' => (int) $plans->sum('lessons_total'),
            'lessons_completed' => (int) $plans->sum('lessons_completed'),
            'sessions_total' => $sessions->count(),
            'sessions_completed' => $sessions->where('status', 'Completed')->count(),
            'sessions_pending' => $sessions->whereIn('status', ['Pending', 'In Progress'])->count(),
            'sessions_missed' => $sessions->where('status', 'Missed')->count(),
            'single_sessions' => $singles->count(),
            'streak_days' => $this->streak($sessions, $today),
            'this_week' => [
                'from' => $weekFrom, 'to' => $weekTo,
                'planned_minutes' => (int) $week->sum(fn (CalendarEvent $e) => $e->plannedMinutes()),
                'completed_minutes' => (int) $week->where('status', 'Completed')->sum(fn (CalendarEvent $e) => $e->plannedMinutes()),
                'sessions_completed' => $week->where('status', 'Completed')->count(),
                'sessions_total' => $week->count(),
            ],
            'last_7_days' => $this->days($sessions, $today, 7),
            'by_category' => $this->byCategory($sessions),
            'plans' => $plans->map(fn ($p) => [
                'id' => $p['id'], 'name' => $p['name'], 'end_date' => $p['end_date'], 'days_remaining' => $p['days_remaining'], 'daily_hours' => $p['daily_hours'],
                'status' => $p['status'], 'actual_progress' => $p['actual_progress'], 'expected_progress' => $p['expected_progress'],
                'progress_status' => $p['progress_status'], 'lessons_total' => $p['lessons_total'], 'lessons_completed' => $p['lessons_completed'],
            ])->values()->all(),
            'overload_warnings' => $plans->where('overload_warning', true)->map(fn ($p) => ['plan_id' => $p['id'], 'name' => $p['name'], 'message' => $p['overload_message']])->values()->all(),
        ];
    }

    /**
     * Progress of one plan plus what was studied on each of the last days.
     *
     * @return array<string, mixed>
     */
    public function forPlan(SelfStudyPlan $plan, int $days = 14): array
    {
        $today = Carbon::parse($this->finder->nowLocal($plan->user)->toDateString());
        $sessions = CalendarEvent::where('self_study_plan_id', $plan->id)->whereNotIn('status', ['Rescheduled', 'Cancelled'])->get();
        $present = $this->plans->present($plan);

        return [
            'plan' => $present,
            'history' => $this->days($sessions, $today, $days),
            'streak_days' => $this->streak($sessions, $today),
        ];
    }

    /**
     * What happened recently (completed, uncompleted, missed), newest first.
     *
     * @return array<int, array<string, mixed>>
     */
    public function activity(User $user, int $limit = 20): array
    {
        $tz = $user->schedulingSettings()['timezone'];
        $labels = ['task_completed' => 'Completed', 'task_uncompleted' => 'Marked as not completed', 'task_missed' => 'Marked as missed'];

        return SelfStudyLog::where('user_id', $user->id)->orderByDesc('id')->limit($limit)->get()->map(fn (SelfStudyLog $l) => [
            'id' => $l->id,
            'action' => $l->action,
            'label' => $labels[$l->action] ?? $l->action,
            'title' => $l->metadata['title'] ?? CalendarEvent::find($l->calendar_event_id)?->title ?? 'Deleted task',
            'minutes' => (int) ($l->metadata['minutes'] ?? 0),
            'linked' => (bool) ($l->metadata['linked'] ?? false),
            'old_status' => $l->old_status,
            'new_status' => $l->new_status,
            'at' => $l->created_at->copy()->setTimezone($tz)->format('Y-m-d H:i'),
        ])->all();
    }

    // ------------------------------------------------------------------ helpers

    /** Every self-study session that counts (rescheduled / cancelled rows are history). @return Collection<int, CalendarEvent> */
    private function sessions(User $user): Collection
    {
        return CalendarEvent::where('user_id', $user->id)->where('event_type', 'self_study')->whereNotIn('status', ['Rescheduled', 'Cancelled'])->get();
    }

    /**
     * Minutes planned and completed on each of the last $count days, oldest first.
     *
     * @return array<int, array{date:string,planned_minutes:int,completed_minutes:int,sessions_completed:int}>
     */
    private function days(Collection $sessions, Carbon $today, int $count): array
    {
        $byDay = $sessions->groupBy(fn (CalendarEvent $e) => $e->start_at->toDateString());
        $out = [];

        for ($i = $count - 1; $i >= 0; $i--) {
            $date = $today->copy()->subDays($i)->toDateString();
            $day = $byDay->get($date, collect());
            $out[] = [
                'date' => $date,
                'planned_minutes' => (int) $day->sum(fn (CalendarEvent $e) => $e->plannedMinutes()),
                'completed_minutes' => (int) $day->where('status', 'Completed')->sum(fn (CalendarEvent $e) => $e->plannedMinutes()),
                'sessions_completed' => $day->where('status', 'Completed')->count(),
            ];
        }

        return $out;
    }

    /** Days in a row (up to today, or up to yesterday when today has nothing yet) with a completed session. */
    private function streak(Collection $sessions, Carbon $today): int
    {
        $days = $sessions->where('status', 'Completed')->map(fn (CalendarEvent $e) => $e->start_at->toDateString())->unique()->flip();
        $cursor = $today->copy();
        if (! $days->has($cursor->toDateString())) {
            $cursor->subDay();
        }

        $streak = 0;
        while ($days->has($cursor->toDateString())) {
            $streak++;
            $cursor->subDay();
        }

        return $streak;
    }

    /** @return array<int, array{category:string,planned_minutes:int,completed_minutes:int,percent:float,sessions:int}> */
    private function byCategory(Collection $sessions): array
    {
        return $sessions->groupBy(fn (CalendarEvent $e) => $e->category ?? 'General learning')->map(function (Collection $group, string $category) {
            $planned = (int) $group->sum(fn (CalendarEvent $e) => $e->plannedMinutes());
            $done = (int) $group->where('status', 'Completed')->sum(fn (CalendarEvent $e) => $e->plannedMinutes());

            return [
                'category' => $category, 'planned_minutes' => $planned, 'completed_minutes' => $done,
                'percent' => $planned > 0 ? round($done / $planned * 100, 1) : 0.0, 'sessions' => $group->count(),
            ];
        })->sortByDesc('planned_minutes')->values()->all();
    }
}
