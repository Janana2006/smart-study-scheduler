<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\Project;
use App\Models\ProjectSession;
use App\Models\SelfStudyPlan;
use App\Models\StudySession;
use App\Models\User;
use App\Support\TimeUtil;
use Carbon\Carbon;
use Illuminate\Support\Collection;

/**
 * Everything the read-only Dashboard shows, calculated from the signed-in user's real records.
 *
 * Nothing is stored here and nothing is created. The Dashboard reads the same exam sessions, project sessions and
 * calendar events (self study, manual tasks, lectures, fixed events) that the Timetable and the Calendar show, so
 * completing, uncompleting, missing, moving, adding or deleting work anywhere changes these numbers on the next load.
 * The protected sleep time (00:00-04:00) is never shown here and is never a record.
 */
class DashboardService
{
    /** Statuses of records that no longer count: replaced by a rescheduled copy, cancelled or skipped. */
    private const IGNORED = ['Rescheduled', 'Cancelled', 'Skipped'];

    public function __construct(
        private CalendarService $calendar,
        private TimetableService $timetable,
        private DailyWorkloadService $workload,
        private FreeSlotFinderService $finder,
        private ProgressCalculationService $examProgress,
        private ProjectProgressCalculationService $projectProgress,
        private SelfStudyPlanService $plans,
    ) {
    }

    /** @return array<string, mixed> */
    public function build(User $user): array
    {
        $today = $this->todayData($user);

        return [
            'user' => ['id' => $user->id, 'name' => $user->name],
            'today' => $today['today'],
            'overall_progress' => $this->overall($user),
            'today_timetable' => $today['today_timetable'],
            'focus_items' => $today['focus_items'],
            'upcoming_deadlines' => $this->deadlines($user),
            'missed_items' => $this->missed($user),
        ];
    }

    // ------------------------------------------------------------------ today

    /** @return array{today:array<string,mixed>,today_timetable:array<int,array<string,mixed>>,focus_items:array<int,array<string,mixed>>} */
    public function todayData(User $user): array
    {
        $now = $this->finder->nowLocal($user);
        $date = $now->toDateString();
        $entries = $this->todayEntries($user, $date);

        // work counts towards the day's numbers; lectures and other fixed events do not
        $work = array_values(array_filter($entries, fn ($e) => $e['is_work'] && ! in_array($e['status'], self::IGNORED, true)));
        $planned = (int) array_sum(array_column($work, 'minutes'));
        $done = (int) array_sum(array_map(fn ($e) => $e['minutes'], array_filter($work, fn ($e) => $e['status'] === 'Completed')));
        $capacity = (int) $this->workload->forDay($user, $date)['capacity_minutes'];
        $ratio = $capacity > 0 ? $planned / $capacity : ($planned > 0 ? 2.0 : 0.0);

        return [
            'today' => [
                'date' => $date,
                'timezone' => $user->schedulingSettings()['timezone'],
                'planned_minutes' => $planned,
                'completed_minutes' => $done,
                'remaining_minutes' => max(0, $planned - $done),
                'completed_tasks' => count(array_filter($work, fn ($e) => $e['status'] === 'Completed')),
                'total_tasks' => count($work),
                'daily_capacity_minutes' => $capacity,
                'capacity_minutes' => $capacity,
                'capacity_used_percentage' => $capacity > 0 ? round($planned / $capacity * 100, 1) : 0.0,
                'workload_status' => $this->workloadStatus($planned, $ratio),
            ],
            'today_timetable' => $entries,
            'focus_items' => $this->focus($entries),
        ];
    }

    private function workloadStatus(int $planned, float $ratio): string
    {
        return match (true) {
            $planned === 0 => 'Free',
            $ratio > 1.0 => 'Overloaded',
            $ratio > (float) config('scheduling.almost_full_max') => 'Full',
            $ratio > (float) config('scheduling.balanced_max') => 'Almost full',
            default => 'Balanced',
        };
    }

    /**
     * Today's real scheduled items, in time order. Sleep never appears: it is not a record, and an "unavailable"
     * event that is really sleep is hidden too.
     *
     * @return array<int, array<string, mixed>>
     */
    private function todayEntries(User $user, string $date): array
    {
        $items = array_filter(
            $this->calendar->flagConflicts($this->calendar->items($user, $date, $date)),
            fn ($i) => $i['date'] === $date && ! $i['all_day'] && ! $this->isSleepItem($i)
        );

        return array_values(array_map(fn ($i) => $this->timetable->entry($i), $items));
    }

    private function isSleepItem(array $item): bool
    {
        return $item['event_type'] === 'unavailable' && preg_match('/sleep/i', (string) $item['title']) === 1;
    }

    /**
     * Today's unfinished items. Order: high priority first, then lectures and fixed events, then medium and low
     * priority; inside a group the closest deadline, then exam, project and self-study work, then the start time.
     *
     * @param  array<int, array<string, mixed>>  $entries
     * @return array<int, array<string, mixed>>
     */
    private function focus(array $entries): array
    {
        $open = array_values(array_filter($entries, fn ($e) => in_array($e['status'], ['Pending', 'In Progress'], true)));
        $deadlines = $this->deadlineLookup($open);

        $out = array_map(function ($e) use ($deadlines) {
            $deadline = $deadlines[$e['id']] ?? null;
            $group = match (true) {
                $e['priority'] === 'High' => 0,
                $e['is_fixed'] || ! $e['is_work'] => 1,
                $e['priority'] === 'Medium' => 2,
                default => 3,
            };
            $typeRank = match ($e['category']) {
                'exam_study', 'exam_revision', 'past_paper', 'exam' => 0,
                'project_work', 'project_review' => 1,
                'self_study' => 2,
                default => 3,
            };

            return [
                'id' => $e['id'], 'title' => $e['title'], 'event_type' => $e['event_type'], 'category' => $e['category'], 'origin' => $e['origin'],
                'source' => $e['source'], 'start_time' => $e['start_time'], 'end_time' => $e['end_time'], 'minutes' => $e['minutes'],
                'priority' => $e['priority'], 'related_name' => $e['related_name'], 'status' => $e['status'], 'is_fixed' => $e['is_fixed'],
                'is_work' => $e['is_work'], 'deadline' => $deadline, 'can_complete' => $e['actions']['can_complete'],
                '_sort' => [$group, $deadline ?? '9999-12-31', $typeRank, $e['start_at']],
            ];
        }, $open);

        usort($out, fn ($a, $b) => $a['_sort'] <=> $b['_sort']);

        return array_map(function ($e) {
            unset($e['_sort']);

            return $e;
        }, array_slice($out, 0, 10));
    }

    /**
     * The date each item is working towards: the exam date, the project deadline or the end of the study plan.
     *
     * @param  array<int, array<string, mixed>>  $entries
     * @return array<string, string> entry id => Y-m-d
     */
    private function deadlineLookup(array $entries): array
    {
        $exams = Exam::whereIn('id', array_filter(array_column($entries, 'exam_id')))->get()->keyBy('id');
        $projects = Project::whereIn('id', array_filter(array_column($entries, 'project_id')))->get()->keyBy('id');
        $plans = SelfStudyPlan::whereIn('id', array_filter(array_map(fn ($e) => $e['plan']['id'] ?? null, $entries)))->get()->keyBy('id');

        $map = [];
        foreach ($entries as $e) {
            $date = match (true) {
                ! empty($e['plan']['id']) => $plans->get($e['plan']['id'])?->end_date?->toDateString(),
                ! empty($e['exam_id']) => $exams->get($e['exam_id'])?->exam_date?->toDateString(),
                ! empty($e['project_id']) => $projects->get($e['project_id'])?->deadline?->toDateString(),
                default => $e['due_date'] ?? null,
            };
            if ($date) {
                $map[$e['id']] = $date;
            }
        }

        return $map;
    }

    // ------------------------------------------------------------------ overall progress

    /**
     * ONE progress figure for everything: exam sessions, project sessions, self-study tasks and manual tasks.
     * Records replaced by a rescheduled copy are not counted twice.
     *
     * @return array<string, mixed>
     */
    public function overall(User $user): array
    {
        $now = $this->finder->nowLocal($user);
        $nowStamp = $now->format('Y-m-d H:i');
        $records = $this->records($user);

        $total = $records->count();
        $completed = $records->where('status', 'Completed')->count();
        $totalMinutes = (int) $records->sum('minutes');
        $doneMinutes = (int) $records->where('status', 'Completed')->sum('minutes');

        $percentage = $totalMinutes > 0 ? min(100.0, max(0.0, $doneMinutes / $totalMinutes * 100)) : 0.0;
        // what the schedule says should be finished by now: everything whose time has already passed
        $expectedMinutes = (int) $records->filter(fn ($r) => $r['end'] <= $nowStamp)->sum('minutes');
        $expected = $totalMinutes > 0 ? min(100.0, $expectedMinutes / $totalMinutes * 100) : 0.0;

        return [
            'completed_tasks' => $completed,
            'total_tasks' => $total,
            'remaining_tasks' => max(0, $total - $completed),
            'completed_minutes' => $doneMinutes,
            'total_planned_minutes' => $totalMinutes,
            'remaining_minutes' => max(0, $totalMinutes - $doneMinutes),
            'percentage' => round($percentage, 2),
            'expected_percentage' => round($expected, 2),
            'status' => $this->status($totalMinutes, $doneMinutes, $percentage, $expected, $expectedMinutes, $user),
        ];
    }

    /**
     * No work planned / Not started / Completed come from the numbers. Otherwise actual progress is compared with what
     * the schedule expects by now: close = On track, a little behind or a deadline within 3 days = Needs attention,
     * far behind = Behind. Before anything was due it is simply In progress.
     */
    private function status(int $totalMinutes, int $doneMinutes, float $percentage, float $expected, int $expectedMinutes, User $user): string
    {
        if ($totalMinutes === 0) {
            return 'No work planned';
        }
        if ($percentage >= 100) {
            return 'Completed';
        }
        if ($doneMinutes === 0) {
            return 'Not started';
        }
        if ($expectedMinutes === 0) {
            return 'In progress';
        }

        $diff = $percentage - $expected;
        if ($diff <= -15) {
            return 'Behind';
        }
        if ($diff < -5 || ($diff < 0 && $this->deadlineWithin($user, 3))) {
            return 'Needs attention';
        }

        return 'On track';
    }

    private function deadlineWithin(User $user, int $days): bool
    {
        return collect($this->deadlines($user))->contains(fn ($d) => $d['days_remaining'] >= 0 && $d['days_remaining'] <= $days && in_array($d['type'], ['exam', 'project', 'self_study_plan'], true));
    }

    /** @return Collection<int, array{status:string,minutes:int,end:string}> */
    private function records(User $user): Collection
    {
        $rows = collect();

        StudySession::whereHas('exam', fn ($q) => $q->where('user_id', $user->id))->whereNotIn('status', self::IGNORED)
            ->get(['id', 'status', 'estimated_minutes', 'scheduled_date', 'start_time', 'end_time'])
            ->each(fn (StudySession $s) => $rows->push($this->row($s->status, (int) $s->estimated_minutes, $s->scheduled_date, $s->start_time, $s->end_time)));

        ProjectSession::whereHas('project', fn ($q) => $q->where('user_id', $user->id))->whereNotIn('status', self::IGNORED)
            ->get(['id', 'status', 'estimated_minutes', 'scheduled_date', 'start_time', 'end_time'])
            ->each(fn (ProjectSession $s) => $rows->push($this->row($s->status, (int) $s->estimated_minutes, $s->scheduled_date, $s->start_time, $s->end_time)));

        // self-study tasks and manual tasks are the work-type calendar events (lectures and fixed events are not tasks)
        CalendarEvent::where('user_id', $user->id)->whereIn('event_type', CalendarEvent::WORK_TYPES)->whereNotIn('status', self::IGNORED)->get()
            ->each(fn (CalendarEvent $e) => $rows->push(['status' => $e->status, 'minutes' => $e->plannedMinutes(), 'end' => $e->end_at->format('Y-m-d H:i')]));

        return $rows;
    }

    /** @return array{status:string,minutes:int,end:string} */
    private function row(string $status, int $minutes, Carbon $date, string $start, string $end): array
    {
        $endMinutes = TimeUtil::endMinutes($end, TimeUtil::toMinutes($start));

        return ['status' => $status, 'minutes' => $minutes, 'end' => Carbon::parse($date->toDateString())->addMinutes($endMinutes)->format('Y-m-d H:i')];
    }

    // ------------------------------------------------------------------ deadlines

    /**
     * Exam dates, project deadlines, study-plan end dates and the next fixed events, nearest first.
     *
     * @return array<int, array<string, mixed>>
     */
    public function deadlines(User $user): array
    {
        $today = Carbon::parse($this->finder->nowLocal($user)->toDateString());
        $out = [];

        Exam::where('user_id', $user->id)->whereDate('exam_date', '>=', $today->toDateString())->get()->each(function (Exam $e) use (&$out, $today) {
            $out[] = $this->deadline('exam', $e->id, $e->name, $e->exam_date, $e->exam_time ? substr((string) $e->exam_time, 0, 5) : null, $today,
                $this->examProgress->calculate($e)['actual_progress'], "/exams/{$e->id}", 'View exam');
        });

        Project::where('user_id', $user->id)->where('status', 'Active')->get()->each(function (Project $p) use (&$out, $today) {
            $out[] = $this->deadline('project', $p->id, $p->name, $p->deadline, null, $today,
                $this->projectProgress->calculate($p)['actual_progress'], "/projects/{$p->id}", 'View project');
        });

        SelfStudyPlan::where('user_id', $user->id)->where('status', 'Active')->with('lessons')->get()->each(function (SelfStudyPlan $plan) use (&$out, $today) {
            $p = $this->plans->progress($plan, $today);
            if ($p['status'] !== 'Completed') {
                $out[] = $this->deadline('self_study_plan', $plan->id, $plan->name, $plan->end_date, null, $today, $p['actual_progress'], "/self-study/plans/{$plan->id}", 'View self study');
            }
        });

        // important fixed events in the next 7 days (lectures are routine, so they are left out)
        $from = $this->finder->nowLocal($user)->format('Y-m-d H:i:s');
        CalendarEvent::where('user_id', $user->id)->where('is_fixed', true)->whereNotIn('event_type', array_merge(CalendarEvent::WORK_TYPES, ['lecture']))
            ->where('status', 'Pending')->where('start_at', '>=', $from)->where('start_at', '<', $today->copy()->addDays(8)->startOfDay())
            ->orderBy('start_at')->limit(5)->get()->each(function (CalendarEvent $e) use (&$out, $today) {
                $out[] = $this->deadline('fixed_event', $e->id, $e->title, Carbon::parse($e->start_at->toDateString()), $e->start_at->format('H:i'), $today, null, '/calendar', 'View calendar');
            });

        usort($out, fn ($a, $b) => [$a['date'], $a['time'] ?? '', $a['title']] <=> [$b['date'], $b['time'] ?? '', $b['title']]);

        return array_slice($out, 0, 10);
    }

    /** @return array<string, mixed> */
    private function deadline(string $type, int $id, string $title, Carbon $date, ?string $time, Carbon $today, ?float $progress, string $link, string $linkLabel): array
    {
        $days = (int) $today->diffInDays($date->copy()->startOfDay(), false);
        $status = match (true) {
            $days < 0 => 'Overdue',
            $days === 0 => 'Due today',
            $days <= 3 => 'Due within 3 days',
            $days <= 7 => 'Due within 7 days',
            default => 'Later',
        };

        return [
            'type' => $type, 'id' => $id, 'title' => $title, 'date' => $date->toDateString(), 'time' => $time, 'days_remaining' => $days,
            'deadline_status' => $status, 'progress' => $progress, 'warning' => in_array($status, ['Overdue', 'Due today', 'Due within 3 days'], true),
            'link' => $link, 'link_label' => $linkLabel,
        ];
    }

    // ------------------------------------------------------------------ missed work

    /**
     * Work that was missed, or whose time has passed without being completed (last 30 days), newest first.
     * Nothing is deleted or moved here.
     *
     * @return array<int, array<string, mixed>>
     */
    public function missed(User $user): array
    {
        $now = $this->finder->nowLocal($user);
        $nowStamp = $now->format('Y-m-d H:i');
        $items = $this->calendar->items($user, $now->copy()->subDays(30)->toDateString(), $now->toDateString());

        $missed = array_filter($items, fn ($i) => $i['is_work'] && ! $i['all_day'] && (
            $i['status'] === 'Missed' || (in_array($i['status'], ['Pending', 'In Progress'], true) && $i['end_at'] < $nowStamp)
        ));
        usort($missed, fn ($a, $b) => $b['start_at'] <=> $a['start_at']);

        return array_map(function ($i) {
            $e = $this->timetable->entry($i);

            return [
                'id' => $e['id'], 'title' => $e['title'], 'date' => $e['date'], 'start_time' => $e['start_time'], 'end_time' => $e['end_time'],
                'minutes' => $e['minutes'], 'event_type' => $e['event_type'], 'category' => $e['category'], 'origin' => $e['origin'],
                'related_name' => $e['related_name'], 'status' => $e['status'] === 'Missed' ? 'Missed' : 'Overdue', 'priority' => $e['priority'],
                'can_reschedule' => $e['actions']['can_reschedule'],
            ];
        }, array_slice(array_values($missed), 0, 10));
    }
}
