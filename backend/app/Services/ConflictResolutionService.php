<?php

namespace App\Services;

use App\Exceptions\SchedulingConflictException;
use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\Project;
use App\Models\ProgressLog;
use App\Models\ProjectProgressLog;
use App\Models\ProjectSession;
use App\Models\StudySession;
use App\Models\User;
use App\Support\TimeUtil;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Moves flexible work out of the way of fixed events and keeps days balanced.
 *
 * Rules that always hold:
 *  - fixed events, completed work and locked work are never moved automatically;
 *  - postponed work is never deleted: the original row is kept (status "Rescheduled") and a new Pending row
 *    linked through rescheduled_from_id is created for the same exam / project / lesson / task;
 *  - nothing is placed in the sleep window, over another item, after a deadline or in a protected final period.
 */
class ConflictResolutionService
{
    public const REASON_LECTURE = 'Lecture conflict';
    public const REASON_FIXED = 'Fixed event conflict';
    public const REASON_MISSED = 'Missed task';
    public const REASON_USER = 'User rescheduled';
    public const REASON_OVERLOAD = 'Overloaded day';

    public function __construct(
        private FreeSlotFinderService $finder,
        private DailyWorkloadService $workload,
    ) {
    }

    // ================================================================== conflict detection

    /**
     * Existing items that overlap [start, end].
     *
     * movable    flexible, incomplete work that may be moved automatically
     * blocked    fixed events and locked / fixed work (never moved automatically)
     * preserved  completed work (kept as it is)
     *
     * @param  array{ignore_event_id?:int,exclude?:array}  $opts
     * @return array{movable:array,blocked:array,preserved:array}
     */
    public function conflictsFor(User $user, Carbon $start, Carbon $end, array $opts = []): array
    {
        $exclude = $opts['exclude'] ?? [];
        if (! empty($opts['ignore_event_id'])) {
            $exclude['event'] = array_merge($exclude['event'] ?? [], [$opts['ignore_event_id']]);
        }

        $result = ['movable' => [], 'blocked' => [], 'preserved' => []];
        $seen = [];

        for ($d = $start->copy()->startOfDay(); $d->lt($end); $d->addDay()) {
            $date = $d->toDateString();
            $segStart = $date === $start->toDateString() ? $start->hour * 60 + $start->minute : 0;
            $segEnd = $date === $end->toDateString() ? $end->hour * 60 + $end->minute : 1440;
            if ($segEnd <= $segStart) {
                continue;
            }

            foreach ($this->finder->busyItems($user, $date, $exclude) as $item) {
                if (! ($item['start'] < $segEnd && $item['end'] > $segStart)) {
                    continue;
                }
                $key = $item['source'].'-'.$item['id'];
                if (isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;

                $row = $this->itemForApi($item, $date);
                if ($item['status'] === 'Completed') {
                    $result['preserved'][] = $row;
                } elseif (! $item['work'] || $item['locked'] || $item['fixed']) {
                    $result['blocked'][] = $row;
                } else {
                    $result['movable'][] = $row;
                }
            }
        }

        return $result;
    }

    private function itemForApi(array $item, string $date): array
    {
        return [
            'source' => ['study' => 'study_session', 'project' => 'project_session', 'event' => 'calendar_event', 'exam' => 'exam'][$item['source']],
            'id' => $item['id'],
            'title' => $item['title'],
            'type' => $item['type'],
            'date' => $date,
            'start_time' => TimeUtil::fromMinutes($item['start']),
            'end_time' => TimeUtil::fromMinutes($item['end']),
            'minutes' => $item['end'] - $item['start'],
            'status' => $item['status'],
            'is_fixed' => (bool) $item['fixed'],
            'is_locked' => (bool) $item['locked'],
        ];
    }

    // ================================================================== new fixed event

    /**
     * Move every movable item that overlaps a saved fixed event.
     *
     * @return array<string, mixed> summary (moved / unresolved / preserved / blocked / message / notice)
     */
    public function resolveForEvent(CalendarEvent $event): array
    {
        $user = $event->user;
        $conflicts = $this->conflictsFor($user, $event->start_at, $event->end_at, ['ignore_event_id' => $event->id]);
        $reason = $event->event_type === 'lecture' ? self::REASON_LECTURE : self::REASON_FIXED;

        $moved = [];
        $unresolved = [];
        foreach ($this->sortRows($conflicts['movable']) as $row) {
            $model = $this->modelFor($row['source'], $row['id']);
            if (! $model) {
                continue;
            }
            $r = $this->postpone($model, $reason);
            $r['status'] === 'moved' ? $moved[] = $r : $unresolved[] = $r;
        }

        return $this->summary($moved, $unresolved, $conflicts['preserved'], $conflicts['blocked'], $reason);
    }

    // ================================================================== postponement

    /**
     * Postpone one piece of work to the next free slot.
     *
     * @param  array{from?:Carbon,preferred_start?:int,allow_earlier?:bool}  $opts
     * @return array<string, mixed> ['status' => 'moved'|'unresolved'|'skipped', ...]
     */
    public function postpone(Model $session, string $reason, array $opts = []): array
    {
        $d = $this->describe($session);

        if ($d['status'] === 'Completed') {
            return $this->result('skipped', $d, null, $reason, 'Completed work is never moved automatically.');
        }
        if ($d['locked'] || $d['fixed']) {
            return $this->result('skipped', $d, null, $reason, 'Locked or fixed work is not moved without confirmation.');
        }

        $from = $opts['from'] ?? Carbon::parse($d['date'].' '.TimeUtil::fromMinutes($d['start']));
        $limits = $this->limits($d);
        $slot = $this->finder->findNextSlot($d['user'], $d['minutes'], $from, [
            'exclude' => [$d['key'] => [$d['id']]],
            'until' => $limits['until'],
            'allowed' => $limits['allowed'],
            'preferred_start' => $opts['preferred_start'] ?? 480,
            'allow_earlier' => $opts['allow_earlier'] ?? true,
        ]);

        if (! $slot) {
            return $this->result('unresolved', $d, null, $reason, $this->cannotFitMessage($d, $from, $limits));
        }

        $new = $this->supersede($session, $d, $slot['date'], $slot['start'], $slot['end'], $reason);

        return $this->result('moved', $d, ['date' => $slot['date'], 'start' => $slot['start'], 'end' => $slot['end'], 'model' => $new], $reason);
    }

    /**
     * Keep the original as history (status Rescheduled) and create a linked Pending copy at the new time.
     */
    private function supersede(Model $original, array $d, string $date, int $start, int $end, string $reason): Model
    {
        // Last line of defence for the strict sleep rule: work is never written into the sleep window.
        if ($end > 1440 || $this->finder->isInSleep($d['user'], $start, $end)) {
            throw new SchedulingConflictException('Work cannot be scheduled during your sleep time.', 'sleep_time', 422);
        }

        return DB::transaction(function () use ($original, $d, $date, $start, $end, $reason) {
            $oldStatus = $original->status;

            if ($original instanceof CalendarEvent) {
                $originalStart = $original->original_start_at ?? $original->start_at;
                $originalEnd = $original->original_end_at ?? $original->end_at;
                $original->update(['status' => 'Rescheduled', 'reschedule_reason' => $reason]);

                $new = $original->replicate();
                $new->fill([
                    'start_at' => Carbon::parse($date.' '.TimeUtil::fromMinutes($start)),
                    'end_at' => Carbon::parse($date.' '.TimeUtil::fromMinutes($end)),
                    'status' => 'Pending', 'completed_at' => null, 'is_locked' => false,
                    'rescheduled_from_id' => $original->id, 'reschedule_reason' => $reason,
                    'original_start_at' => $originalStart, 'original_end_at' => $originalEnd,
                ]);
                $new->save();

                return $new;
            }

            $originalDate = $original->original_scheduled_date ?? $original->scheduled_date;
            $originalStart = $original->original_start_time ?? $original->start_time;
            $originalEnd = $original->original_end_time ?? $original->end_time;
            $from = $original->scheduled_date->toDateString().' '.substr($original->start_time, 0, 5);

            $original->update([
                'status' => 'Rescheduled', 'reschedule_reason' => $reason,
                'original_scheduled_date' => $originalDate, 'original_start_time' => $originalStart, 'original_end_time' => $originalEnd,
            ]);

            $new = $original->replicate();
            $new->fill([
                'scheduled_date' => $date,
                'start_time' => TimeUtil::toTimeColumn($start),
                'end_time' => TimeUtil::toTimeColumn($end),
                'status' => 'Pending', 'completed_at' => null, 'is_fixed' => false, 'is_locked' => false,
                'rescheduled_from_id' => $original->id, 'reschedule_reason' => $reason,
                'original_scheduled_date' => $originalDate, 'original_start_time' => $originalStart, 'original_end_time' => $originalEnd,
            ]);
            $new->save();

            $meta = [
                'from' => $from, 'to' => $date.' '.TimeUtil::fromMinutes($start), 'reason' => $reason,
                'new_session_id' => $new->id, 'remaining_minutes' => $d['minutes'],
            ];
            if ($original instanceof StudySession) {
                ProgressLog::record($original->exam, 'session_rescheduled', $original->lesson, $original, $oldStatus, 'Rescheduled', $meta);
            } else {
                ProjectProgressLog::record($original->project, 'session_rescheduled', $original->task, $original, $oldStatus, 'Rescheduled', $meta);
            }

            return $new;
        });
    }

    // ================================================================== user (manual / drag) reschedule

    /**
     * Move work to a time the user chose. Rejects sleep time, overlaps, passed times and deadline overflow;
     * overload and locked work need an explicit confirmation flag.
     *
     * @param  array{reason?:string,confirm_overload?:bool,confirm_locked?:bool}  $opts
     */
    public function reschedule(Model $session, string $date, string $startTime, string $endTime, array $opts = []): Model
    {
        $d = $this->describe($session);
        $user = $d['user'];
        $reason = $opts['reason'] ?? self::REASON_USER;

        if ($d['status'] === 'Completed') {
            throw ValidationException::withMessages(['status' => ['A completed session cannot be rescheduled.']]);
        }
        if ($d['status'] === 'Rescheduled') {
            throw ValidationException::withMessages(['status' => ['This session was already rescheduled. Reschedule its replacement instead.']]);
        }
        if (($d['locked'] || $d['fixed']) && empty($opts['confirm_locked'])) {
            throw new SchedulingConflictException(
                'This work is locked. Confirm to move it anyway.', 'locked_confirmation_required', 409, [], 'status'
            );
        }

        $start = TimeUtil::toMinutes($startTime);
        $end = TimeUtil::toMinutes($endTime);
        if ($end <= $start) {
            throw ValidationException::withMessages(['end_time' => ['The end time must be after the start time.']]);
        }

        $nowLocal = $this->finder->nowLocal($user);
        if ($date.' '.$startTime < $nowLocal->format('Y-m-d H:i')) {
            throw ValidationException::withMessages(['scheduled_date' => ['The new time slot cannot be in the past.']]);
        }

        $limits = $this->limits($d);
        if ($error = ($limits['error'])($date)) {
            throw ValidationException::withMessages(['scheduled_date' => [$error]]);
        }

        $minutes = $end - $start;
        $exclude = [$d['key'] => [$d['id']]];

        if ($this->finder->isInSleep($user, $start, $end)) {
            throw new SchedulingConflictException(
                'This time falls in your sleep period. Choose another time.', 'sleep_time', 422,
                ['suggestions' => $this->finder->suggestions($user, $minutes, $date, $start, $limits + ['exclude' => $exclude])]
            );
        }

        $overlaps = array_values(array_filter(
            $this->finder->busyItems($user, $date, $exclude),
            fn ($i) => $i['start'] < $end && $i['end'] > $start
        ));
        if ($overlaps) {
            throw new SchedulingConflictException(
                'This time is already occupied by another event. Choose another time or let the system find the next available slot.',
                'slot_occupied', 422,
                [
                    'conflicts' => array_map(fn ($i) => $this->itemForApi($i, $date), $overlaps),
                    'suggestions' => $this->finder->suggestions($user, $minutes, $date, $start, $limits + ['exclude' => $exclude]),
                ]
            );
        }

        $day = $this->workload->forDay($user, $date, $exclude);
        if ($day['daily_planned_minutes'] + $minutes > $day['capacity_minutes'] && empty($opts['confirm_overload'])) {
            throw new SchedulingConflictException(
                'Moving this work here makes the day overloaded. Confirm to continue.', 'overload_confirmation_required', 409,
                ['workload' => $day, 'projected_minutes' => $day['daily_planned_minutes'] + $minutes], 'scheduled_date'
            );
        }

        return $this->supersede($session, $d, $date, $start, $end, $reason);
    }

    // ================================================================== missed work + overloaded days

    /**
     * Redistribute missed work and relieve overloaded days.
     *
     * @return array<string, mixed>
     */
    public function rebalance(User $user, ?string $from = null, ?string $to = null, bool $includeMissed = true): array
    {
        $now = $this->finder->nowLocal($user);
        $today = $now->toDateString();
        $from = $from && $from > $today ? $from : $today;
        $to = $to ?: Carbon::parse($from)->addDays(14)->toDateString();

        $moved = [];
        $unresolved = [];

        if ($includeMissed) {
            foreach ($this->missedWork($user) as $model) {
                $r = $this->postpone($model, self::REASON_MISSED, ['from' => Carbon::parse($now->format('Y-m-d H:i'))]);
                if ($r['status'] === 'moved') {
                    $moved[] = $r;
                } elseif ($r['status'] === 'unresolved') {
                    $unresolved[] = $r;
                }
            }
        }

        $overloadedDays = [];
        for ($d = Carbon::parse($from); $d->toDateString() <= $to; $d->addDay()) {
            $date = $d->toDateString();
            $stuck = [];

            for ($guard = 0; $guard < 50; $guard++) {
                $day = $this->workload->forDay($user, $date);
                if (! $day['is_overloaded']) {
                    break;
                }
                $overloadedDays[$date] = true;

                $candidate = $this->nextMovable($user, $date, $stuck, $now);
                if (! $candidate) {
                    break;
                }

                $r = $this->postpone($candidate, self::REASON_OVERLOAD, [
                    'from' => Carbon::parse($date)->addDay()->startOfDay(), 'allow_earlier' => false,
                ]);
                if ($r['status'] === 'moved') {
                    $moved[] = $r;
                } else {
                    $stuck[] = $this->describe($candidate)['key'].'-'.$candidate->id;
                    if ($r['status'] === 'unresolved') {
                        $unresolved[] = $r;
                    }
                }
            }
        }

        $stillOverloaded = [];
        for ($d = Carbon::parse($from); $d->toDateString() <= $to; $d->addDay()) {
            $day = $this->workload->forDay($user, $d->toDateString());
            if ($day['is_overloaded']) {
                $stillOverloaded[] = $day;
            }
        }

        $summary = $this->summary($moved, $unresolved, [], [], $overloadedDays ? self::REASON_OVERLOAD : self::REASON_MISSED);
        $summary['overloaded_days'] = $stillOverloaded;
        $summary['overload_warning'] = $stillOverloaded !== [] || $unresolved !== [];
        if ($overloadedDays && $moved) {
            $summary['notice'] = 'This day is overloaded. Flexible work has been moved to the next available slots.';
        }
        if ($stillOverloaded && ! $summary['notice']) {
            $summary['notice'] = 'This day is overloaded. Flexible work has been moved to the next available slots.';
        }

        return $summary;
    }

    /** @return Model[] missed, never-rescheduled work (study sessions, project sessions, manual events). */
    private function missedWork(User $user): array
    {
        $out = [];
        foreach (StudySession::whereHas('exam', fn ($q) => $q->where('user_id', $user->id))->where('status', 'Missed')->get() as $s) {
            $out[] = $s;
        }
        foreach (ProjectSession::whereHas('project', fn ($q) => $q->where('user_id', $user->id))->where('status', 'Missed')->get() as $s) {
            $out[] = $s;
        }
        foreach (CalendarEvent::where('user_id', $user->id)->where('status', 'Missed')->get() as $e) {
            if ($e->isWork()) {
                $out[] = $e;
            }
        }

        return $out;
    }

    /**
     * The best item to push off an overloaded day: lowest priority first, then the one with the
     * furthest deadline (flexible work goes before urgent work), then the latest in the day.
     */
    private function nextMovable(User $user, string $date, array $stuck, Carbon $now): ?Model
    {
        $candidates = [];
        foreach ($this->finder->busyItems($user, $date) as $item) {
            if (! $item['work'] || $item['fixed'] || $item['locked'] || ! in_array($item['status'], ['Pending', 'In Progress'], true)) {
                continue;
            }
            if (in_array($item['source'].'-'.$item['id'], $stuck, true)) {
                continue;
            }
            if ($date === $now->toDateString() && $item['start'] < $now->hour * 60 + $now->minute) {
                continue; // already started / passed today
            }
            $model = $this->modelFor(['study' => 'study_session', 'project' => 'project_session', 'event' => 'calendar_event'][$item['source']], $item['id']);
            if ($model) {
                $d = $this->describe($model);
                $candidates[] = [$d['priority'], $d['until'] ?? '9999-12-31', $item['start'], $model];
            }
        }

        if (! $candidates) {
            return null;
        }

        usort($candidates, fn ($a, $b) => [$a[0], $b[1], $b[2]] <=> [$b[0], $a[1], $a[2]]);

        return $candidates[0][3];
    }

    // ================================================================== describing sessions

    /** Normalised view of a study session, project session or manual work event. */
    public function describe(Model $m): array
    {
        if ($m instanceof StudySession) {
            $m->loadMissing(['exam.user', 'lesson']);
            $d = [
                'key' => 'study', 'user' => $m->exam->user, 'id' => $m->id,
                'date' => $m->scheduled_date->toDateString(),
                'start' => TimeUtil::toMinutes($m->start_time), 'end' => TimeUtil::endMinutes($m->end_time, TimeUtil::toMinutes($m->start_time)),
                'status' => $m->status, 'locked' => $m->is_locked, 'fixed' => $m->is_fixed,
                'priority' => $m->lesson?->priorityWeight() ?? 2, 'title' => $m->title, 'type' => $m->type,
                'context' => $m->exam->name, 'context_type' => 'exam', 'context_id' => $m->exam_id,
            ];
        } elseif ($m instanceof ProjectSession) {
            $m->loadMissing(['project.user', 'task']);
            $weights = ['Low' => 1, 'Medium' => 2, 'High' => 3];
            $d = [
                'key' => 'project', 'user' => $m->project->user, 'id' => $m->id,
                'date' => $m->scheduled_date->toDateString(),
                'start' => TimeUtil::toMinutes($m->start_time), 'end' => TimeUtil::endMinutes($m->end_time, TimeUtil::toMinutes($m->start_time)),
                'status' => $m->status, 'locked' => $m->is_locked, 'fixed' => $m->is_fixed,
                'priority' => $m->task?->priorityWeight() ?? ($weights[$m->project->priority] ?? 2), 'title' => $m->title, 'type' => $m->type,
                'context' => $m->project->name, 'context_type' => 'project', 'context_id' => $m->project_id,
            ];
        } elseif ($m instanceof CalendarEvent) {
            $m->loadMissing('user');
            $d = [
                'key' => 'event', 'user' => $m->user, 'id' => $m->id,
                'date' => $m->start_at->toDateString(),
                'start' => $m->start_at->hour * 60 + $m->start_at->minute,
                'end' => $m->end_at->toDateString() > $m->start_at->toDateString() ? 1440 : $m->end_at->hour * 60 + $m->end_at->minute,
                'status' => $m->status, 'locked' => $m->is_locked, 'fixed' => $m->is_fixed || ! $m->isWork(),
                'priority' => ['Low' => 1, 'Medium' => 2, 'High' => 3][$m->priority] ?? 2, 'title' => $m->title, 'type' => $m->event_type,
                'context' => $m->self_study_plan_id ? (\App\Models\SelfStudyPlan::find($m->self_study_plan_id)?->name ?? 'Self study') : 'Manual task', 'context_type' => $m->source_type, 'context_id' => $m->source_id,
            ];
        } else {
            throw new \InvalidArgumentException('Unsupported schedulable model.');
        }

        $d['minutes'] = max(0, $d['end'] - $d['start']);
        $d['model'] = $m;
        $limits = $this->limits($d);
        $d['until'] = $limits['until'];

        return $d;
    }

    /**
     * Where a piece of work may legally be placed.
     *
     * @return array{until:?string,allowed:callable,error:callable,from:?string}
     */
    public function limits(array $d): array
    {
        $m = $d['model'] ?? null;
        $min = null;     // first allowed date (protected final periods)
        $until = null;   // last allowed date
        $labels = ['past' => null];
        $deadlineDate = null;
        $deadlineWord = null;
        $protectedWord = null;

        if ($m instanceof StudySession) {
            $this->examLimits($m->exam, $m->type === 'Final Revision', $min, $until, $deadlineDate);
            $deadlineWord = 'exam date';
            $protectedWord = 'final revision period';
        } elseif ($m instanceof ProjectSession) {
            $this->projectLimits($m->project, in_array($m->type, ['Final Review', 'Submission Prep'], true), $min, $until, $deadlineDate);
            if ($m->type === 'Work' && $m->task?->due_date) {
                $until = $until ? min($until, $m->task->due_date->toDateString()) : $m->task->due_date->toDateString();
            }
            $deadlineWord = 'project deadline';
            $protectedWord = 'final review period';
        } elseif ($m instanceof CalendarEvent) {
            if ($m->source_type === 'exam' && ($exam = Exam::find($m->source_id))) {
                $this->examLimits($exam, $m->event_type === 'final_revision', $min, $until, $deadlineDate);
                $deadlineWord = 'exam date';
                $protectedWord = 'final revision period';
            } elseif ($m->source_type === 'project' && ($project = Project::find($m->source_id))) {
                $this->projectLimits($project, $m->event_type === 'final_review', $min, $until, $deadlineDate);
                $deadlineWord = 'project deadline';
                $protectedWord = 'final review period';
            }
            if ($m->self_study_plan_id && ($plan = \App\Models\SelfStudyPlan::find($m->self_study_plan_id))) {
                $end = $plan->end_date->toDateString();
                $until = $until ? min($until, $end) : $end;
                $deadlineDate = $end;
                $deadlineWord = 'end date of the study plan';
            }
            if ($m->due_date) {
                $until = $until ? min($until, $m->due_date->toDateString()) : $m->due_date->toDateString();
            }
        }

        $dueUntil = $m instanceof ProjectSession ? $m->task?->due_date?->toDateString() : ($m instanceof CalendarEvent ? $m->due_date?->toDateString() : null);

        return [
            'until' => $until,
            'from' => $min,
            'allowed' => fn (string $date) => ($min === null || $date >= $min) && ($until === null || $date <= $until),
            'error' => function (string $date) use ($min, $until, $deadlineDate, $deadlineWord, $protectedWord, $dueUntil): ?string {
                if ($deadlineDate && $date > $deadlineDate) {
                    return "The new date cannot be after the {$deadlineWord}.";
                }
                if ($dueUntil && $date > $dueUntil) {
                    return "The new date is after this task's due date.";
                }
                if ($until !== null && $date > $until) {
                    return "The new date falls in the protected {$protectedWord}.";
                }
                if ($min !== null && $date < $min) {
                    return "This work belongs in the {$protectedWord}.";
                }

                return null;
            },
        ];
    }

    private function examLimits(Exam $exam, bool $final, ?string &$min, ?string &$until, ?string &$deadline): void
    {
        $examDay = $exam->exam_date->copy()->startOfDay();
        $deadline = $examDay->toDateString();
        if ($final) {
            $min = $examDay->copy()->subDays($exam->final_revision_days)->toDateString();
            $until = $examDay->copy()->subDay()->toDateString();
        } else {
            $until = $examDay->copy()->subDays($exam->final_revision_days + 1)->toDateString();
        }
    }

    private function projectLimits(Project $project, bool $final, ?string &$min, ?string &$until, ?string &$deadline): void
    {
        $deadlineDay = $project->deadline->copy()->startOfDay();
        $deadline = $deadlineDay->toDateString();
        if ($final) {
            $min = $deadlineDay->copy()->subDays(max(0, $project->final_review_days - 1))->toDateString();
            $until = $deadline;
        } else {
            $until = $deadlineDay->copy()->subDays($project->final_review_days)->toDateString();
        }
    }

    // ================================================================== reporting

    private function cannotFitMessage(array $d, Carbon $from, array $limits): string
    {
        return 'Your remaining work cannot fit into the available time before the deadline.';
    }

    private function result(string $status, array $d, ?array $to, string $reason, ?string $note = null): array
    {
        $from = ['date' => $d['date'], 'start_time' => TimeUtil::fromMinutes($d['start']), 'end_time' => TimeUtil::fromMinutes($d['end'])];
        $row = [
            'status' => $status,
            'source' => ['study' => 'study_session', 'project' => 'project_session', 'event' => 'calendar_event'][$d['key']],
            'old_id' => $d['id'],
            'new_id' => $to['model']->id ?? null,
            'title' => $d['title'],
            'minutes' => $d['minutes'],
            'reason' => $reason,
            'from' => $from,
            'to' => $to ? ['date' => $to['date'], 'start_time' => TimeUtil::fromMinutes($to['start']), 'end_time' => TimeUtil::fromMinutes($to['end'])] : null,
            'affected' => ['type' => $d['context_type'], 'id' => $d['context_id'], 'name' => $d['context']],
            'note' => $note,
        ];

        if ($status === 'unresolved') {
            $row += $this->shortfall($d);
        }

        return $row;
    }

    /** Remaining work vs time that is actually left before the deadline. */
    private function shortfall(array $d): array
    {
        $user = $d['user'];
        $limits = $this->limits($d);
        $today = $this->finder->nowLocal($user)->toDateString();
        $until = $limits['until'] ?? Carbon::parse($today)->addDays(14)->toDateString();
        $available = 0;
        $days = 0;
        $exclude = [$d['key'] => [$d['id']]];

        for ($c = Carbon::parse($today); $c->toDateString() <= $until; $c->addDay()) {
            if (! $limits['allowed']($c->toDateString())) {
                continue;
            }
            $days++;
            $day = $this->workload->forDay($user, $c->toDateString(), $exclude);
            $windows = array_sum(array_map(fn ($w) => $w[1] - $w[0], $this->finder->freeWindows($user, $c->toDateString(), ['exclude' => $exclude])));
            $available += max(0, min($day['daily_remaining_capacity'], $windows));
        }

        $missing = max(0, $d['minutes'] - $available);

        return [
            'remaining_work_minutes' => $d['minutes'],
            'available_minutes' => $available,
            'required_additional_minutes_per_day' => $days > 0 ? (int) ceil($missing / $days) : $missing,
            'message' => 'Your remaining work cannot fit into the available time before the deadline.',
        ];
    }

    private function summary(array $moved, array $unresolved, array $preserved, array $blocked, string $reason): array
    {
        $fmt = fn (array $r) => '- '.$r['title'].' → '.Carbon::parse($r['to']['date'])->format('F j').', '.$r['to']['start_time'].'–'.$r['to']['end_time'];
        $message = null;
        if ($moved) {
            $n = count($moved);
            $message = $n.' '.($n === 1 ? 'session was' : 'sessions were').' moved:'."\n".implode("\n", array_map($fmt, $moved));
        }

        $notice = match ($reason) {
            self::REASON_LECTURE => 'This work was moved because a lecture was scheduled at that time.',
            self::REASON_FIXED => 'This work was moved because a fixed event was scheduled at that time.',
            self::REASON_MISSED => 'Missed work was redistributed to the next free slots.',
            self::REASON_OVERLOAD => 'This day is overloaded. Flexible work has been moved to the next available slots.',
            default => null,
        };

        return [
            'moved' => $moved,
            'unresolved' => $unresolved,
            'preserved' => $preserved,
            'blocked' => $blocked,
            'moved_count' => count($moved),
            'message' => $message,
            'notice' => $moved ? $notice : ($unresolved ? 'Your remaining work cannot fit into the available time before the deadline.' : null),
            'overload_warning' => $unresolved !== [],
        ];
    }

    private function sortRows(array $rows): array
    {
        usort($rows, fn ($a, $b) => [$a['date'], $a['start_time']] <=> [$b['date'], $b['start_time']]);

        return $rows;
    }

    private function modelFor(string $source, int $id): ?Model
    {
        return match ($source) {
            'study_session' => StudySession::find($id),
            'project_session' => ProjectSession::find($id),
            'calendar_event' => CalendarEvent::find($id),
            default => null,
        };
    }
}
