<?php

namespace App\Services;

use App\Exceptions\SchedulingConflictException;
use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\Project;
use App\Models\User;
use App\Support\TimeUtil;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Creates and edits calendar events with the scheduling rules enforced:
 * fixed events ask what to do with conflicting work, flexible work is only ever placed in free time.
 */
class CalendarEventService
{
    public const CONFLICT_MESSAGE = 'This event conflicts with existing work. Move the affected work automatically?';
    public const OCCUPIED_MESSAGE = 'This time is already occupied by another event. Choose another time or let the system find the next available slot.';

    public function __construct(
        private FreeSlotFinderService $finder,
        private ConflictResolutionService $resolver,
        private DailyWorkloadService $workload,
        private CalendarService $calendar,
        private EventCompletionService $completion,
    ) {
    }

    /**
     * @return array<string, mixed>  ['event' => item, 'summary' => ?array, 'conflicts' => ?array, 'cancelled' => bool, ...]
     */
    public function create(User $user, array $data): array
    {
        $links = $this->resolveLinks($user, $data); // may fill source_type / source_id from the linked lesson or task
        $this->assertSource($user, $data);

        $type = $data['event_type'];
        $isWork = CalendarEvent::isWorkType($type);
        $fixed = CalendarEvent::isFixedType($type) || (bool) ($data['is_fixed'] ?? false);
        $action = $data['conflict_action'] ?? null;

        if ($action === 'cancel') {
            return ['cancelled' => true, 'event' => null, 'message' => 'Nothing was saved.'];
        }

        $base = [
            'user_id' => $user->id, 'event_type' => $type, 'title' => $data['title'], 'category' => $data['category'] ?? null, 'is_fixed' => $fixed,
            'is_locked' => (bool) ($data['is_locked'] ?? false), 'source_type' => $data['source_type'] ?? null,
            'source_id' => $data['source_id'] ?? null, 'lesson_id' => $links['lesson_id'], 'project_task_id' => $links['project_task_id'],
            'status' => 'Pending', 'priority' => $data['priority'] ?? 'Medium',
            'notes' => $data['notes'] ?? null, 'due_date' => $data['due_date'] ?? null,
        ];

        // ---- flexible work without a chosen time (or auto_schedule): the system finds the slot
        $hasTime = ! empty($data['start_at']) && ! empty($data['end_at']);
        if ($isWork && ! $fixed && (! $hasTime || ($data['auto_schedule'] ?? false))) {
            return $this->autoSchedule($user, $base, $data);
        }

        $start = Carbon::parse($data['start_at']);
        $end = Carbon::parse($data['end_at']);
        $this->assertTimes($start, $end);
        $base += ['start_at' => $start, 'end_at' => $end, 'estimated_minutes' => (int) $start->diffInMinutes($end)];

        // ---- flexible work at a chosen time: refuse overlaps and sleep, never create a conflict
        if ($isWork && ! $fixed) {
            return ['event' => $this->saveFlexible($user, $base, $data), 'cancelled' => false, 'summary' => null];
        }

        // ---- work fixed by the user cannot be placed in sleep time
        if ($isWork && $this->sameDay($start, $end) && $this->finder->isInSleep($user, $start->hour * 60 + $start->minute, $this->endMinute($start, $end))) {
            throw new SchedulingConflictException('This time falls in your sleep period. Choose another time.', 'sleep_time', 422, [
                'suggestions' => $this->suggestionsFor($user, $base, $start, $end),
            ], 'start_at');
        }

        // ---- fixed event: show conflicts before saving
        $conflicts = $this->resolver->conflictsFor($user, $start, $end);
        $hasConflicts = $conflicts['movable'] !== [] || $conflicts['blocked'] !== [];

        if ($hasConflicts && ! $action) {
            if ($data['dry_run'] ?? false) {
                return ['dry_run' => true, 'event' => null, 'conflicts' => $conflicts, 'message' => self::CONFLICT_MESSAGE];
            }
            throw new SchedulingConflictException(self::CONFLICT_MESSAGE, 'conflicts_found', 409, ['conflicts' => $conflicts], 'start_at');
        }
        if (($data['dry_run'] ?? false)) {
            return ['dry_run' => true, 'event' => null, 'conflicts' => $conflicts, 'message' => null];
        }

        return DB::transaction(function () use ($base, $action, $conflicts) {
            $event = CalendarEvent::create($base);
            $summary = null;
            if ($action === 'move') {
                $summary = $this->resolver->resolveForEvent($event);
            }

            return [
                'event' => $this->calendar->fromEvent($event->refresh()),
                'cancelled' => false,
                'summary' => $summary,
                'conflicts' => $action === 'keep' ? $conflicts : ($summary ? ['movable' => $summary['unresolved'], 'blocked' => $conflicts['blocked'], 'preserved' => $conflicts['preserved']] : null),
            ];
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function update(CalendarEvent $event, array $data): array
    {
        // Completing / un-completing / missing goes through the shared service so linked progress is updated too.
        if (isset($data['status'])) {
            $event = $this->applyStatus($event, $data['status']);
        }

        $timeChanged = (isset($data['start_at']) && Carbon::parse($data['start_at'])->ne($event->start_at))
            || (isset($data['end_at']) && Carbon::parse($data['end_at'])->ne($event->end_at));
        $fixed = $event->is_fixed || ! $event->isWork();
        $simple = array_intersect_key($data, array_flip(['title', 'notes', 'priority', 'is_locked', 'due_date']));

        if (! $timeChanged) {
            $event->update($simple);

            return ['event' => $this->calendar->fromEvent($event->refresh()), 'summary' => null];
        }

        $start = Carbon::parse($data['start_at'] ?? $event->start_at);
        $end = Carbon::parse($data['end_at'] ?? $event->end_at);
        $this->assertTimes($start, $end);
        $user = $event->user;

        if ($event->isWork() && $this->sameDay($start, $end)
            && $this->finder->isInSleep($user, $start->hour * 60 + $start->minute, $this->endMinute($start, $end))) {
            throw new SchedulingConflictException('This time falls in your sleep period. Choose another time.', 'sleep_time', 422, [], 'start_at');
        }

        if ($fixed) {
            // fixed events are never moved automatically: ask first and show what is affected
            $conflicts = $this->resolver->conflictsFor($user, $start, $end, ['ignore_event_id' => $event->id]);
            if (empty($data['confirmed'])) {
                throw new SchedulingConflictException(
                    'This is a fixed event. Confirm to move it. '.($conflicts['movable'] ? 'Affected flexible work can be moved instead.' : ''),
                    'fixed_move_confirmation_required', 409, ['conflicts' => $conflicts], 'start_at'
                );
            }

            return DB::transaction(function () use ($event, $simple, $start, $end, $data, $conflicts) {
                $event->update($simple + ['start_at' => $start, 'end_at' => $end]);
                $summary = null;
                if (($data['conflict_action'] ?? 'move') === 'move' && $conflicts['movable']) {
                    $summary = $this->resolver->resolveForEvent($event->refresh());
                }

                return ['event' => $this->calendar->fromEvent($event->refresh()), 'summary' => $summary, 'conflicts' => $conflicts];
            });
        }

        // flexible manual work: validated like a drag in the calendar; history is kept
        if (! in_array($event->status, ['Pending', 'In Progress'], true)) {
            throw ValidationException::withMessages(['status' => ['Only pending work can be moved.']]);
        }
        if (! $this->sameDay($start, $end)) {
            throw ValidationException::withMessages(['end_at' => ['Work must start and end on the same day.']]);
        }

        $new = $this->resolver->reschedule(
            $event, $start->toDateString(), $start->format('H:i'), $this->endMinute($start, $end) === 1440 ? '24:00' : $end->format('H:i'),
            ['confirm_overload' => $data['confirm_overload'] ?? false, 'confirm_locked' => $data['confirm_locked'] ?? false]
        );
        if ($simple) {
            $new->update($simple);
        }

        return ['event' => $this->calendar->fromEvent($new->refresh()), 'summary' => null, 'previous_event_id' => $event->id];
    }

    // ------------------------------------------------------------------ internals

    private function applyStatus(CalendarEvent $event, string $status): CalendarEvent
    {
        if ($status === $event->status || ! in_array($status, ['Pending', 'In Progress', 'Completed', 'Missed', 'Cancelled'], true)) {
            return $event;
        }

        if ($status === 'Completed') {
            return $this->completion->complete($event);
        }
        if ($status === 'Missed') {
            return $this->completion->miss($event);
        }

        if ($event->status === 'Completed') {
            $event = $this->completion->uncomplete($event); // back to Pending, linked progress removed
        }
        if ($status !== $event->status) {
            $event->update(['status' => $status, 'completed_at' => null]);
        }

        return $event->refresh();
    }

    /**
     * Checks that a linked lesson / project task belongs to the user and fills source_type / source_id from it.
     *
     * @return array{lesson_id:?int,project_task_id:?int}
     */
    private function resolveLinks(User $user, array &$data): array
    {
        $links = ['lesson_id' => null, 'project_task_id' => null];

        if (! empty($data['lesson_id'])) {
            $lesson = \App\Models\Lesson::with('exam')->find($data['lesson_id']);
            if (! $lesson || $lesson->exam->user_id !== $user->id) {
                throw ValidationException::withMessages(['lesson_id' => ['The selected lesson does not exist.']]);
            }
            $links['lesson_id'] = $lesson->id;
            $data['source_type'] = 'exam';
            $data['source_id'] = $lesson->exam_id;
        }

        if (! empty($data['project_task_id'])) {
            $task = \App\Models\ProjectTask::with('project')->find($data['project_task_id']);
            if (! $task || $task->project->user_id !== $user->id) {
                throw ValidationException::withMessages(['project_task_id' => ['The selected project task does not exist.']]);
            }
            $links['project_task_id'] = $task->id;
            $data['source_type'] = 'project';
            $data['source_id'] = $task->project_id;
        }

        return $links;
    }

    private function autoSchedule(User $user, array $base, array $data): array
    {
        $minutes = (int) ($data['estimated_minutes'] ?? 0);
        if ($minutes < 5) {
            throw ValidationException::withMessages(['estimated_minutes' => ['Add an estimated duration so a free slot can be found.']]);
        }

        $tmp = new CalendarEvent($base);
        $limits = $this->resolver->limits(['model' => $tmp]);
        $from = ! empty($data['start_at']) ? Carbon::parse($data['start_at']) : $this->finder->nowLocal($user)->startOfDay();
        $from = Carbon::parse($from->format('Y-m-d H:i'));

        $slot = $this->finder->findNextSlot($user, $minutes, $from, [
            'until' => $limits['until'], 'allowed' => $limits['allowed'], 'preferred_start' => 480,
        ]);
        if (! $slot) {
            throw new SchedulingConflictException(
                'Your remaining work cannot fit into the available time before the deadline.', 'no_free_slot', 422, [
                    'remaining_work_minutes' => $minutes,
                    'available_minutes' => 0,
                    'required_additional_minutes_per_day' => $minutes,
                ], 'estimated_minutes'
            );
        }

        $event = CalendarEvent::create($base + [
            'estimated_minutes' => $minutes, 'generation_type' => 'automatic',
            'start_at' => Carbon::parse($slot['date'].' '.TimeUtil::fromMinutes($slot['start'])),
            'end_at' => Carbon::parse($slot['date'].' '.TimeUtil::fromMinutes($slot['end'])),
        ]);

        return ['event' => $this->calendar->fromEvent($event->refresh()), 'cancelled' => false, 'summary' => null, 'auto_scheduled' => true];
    }

    private function saveFlexible(User $user, array $base, array $data): array
    {
        /** @var Carbon $start */
        $start = $base['start_at'];
        $end = $base['end_at'];
        if (! $this->sameDay($start, $end)) {
            throw ValidationException::withMessages(['end_at' => ['Work must start and end on the same day.']]);
        }

        $date = $start->toDateString();
        $s = $start->hour * 60 + $start->minute;
        $e = $this->endMinute($start, $end);
        $minutes = $e - $s;
        $tmp = new CalendarEvent($base);
        $limits = $this->resolver->limits(['model' => $tmp]);

        if ($error = ($limits['error'])($date)) {
            throw ValidationException::withMessages(['start_at' => [$error]]);
        }

        if ($this->finder->isInSleep($user, $s, $e)) {
            throw new SchedulingConflictException('This time falls in your sleep period. Choose another time.', 'sleep_time', 422, [
                'suggestions' => $this->suggestionsFor($user, $base, $start, $end),
            ], 'start_at');
        }

        $overlaps = array_values(array_filter($this->finder->busyItems($user, $date), fn ($i) => $i['start'] < $e && $i['end'] > $s));
        if ($overlaps) {
            throw new SchedulingConflictException(self::OCCUPIED_MESSAGE, 'slot_occupied', 422, [
                'conflicts' => array_map(fn ($i) => [
                    'source' => $i['source'], 'id' => $i['id'], 'title' => $i['title'], 'type' => $i['type'], 'date' => $date,
                    'start_time' => TimeUtil::fromMinutes($i['start']), 'end_time' => TimeUtil::fromMinutes($i['end']),
                ], $overlaps),
                'suggestions' => $this->suggestionsFor($user, $base, $start, $end),
            ], 'start_at');
        }

        $day = $this->workload->forDay($user, $date);
        if ($day['daily_planned_minutes'] + $minutes > $day['capacity_minutes'] && empty($data['confirm_overload'])) {
            throw new SchedulingConflictException(
                'Adding this work makes the day overloaded. Confirm to continue.', 'overload_confirmation_required', 409,
                ['workload' => $day], 'start_at'
            );
        }

        return $this->calendar->fromEvent(CalendarEvent::create($base)->refresh());
    }

    private function suggestionsFor(User $user, array $base, Carbon $start, Carbon $end): array
    {
        $limits = $this->resolver->limits(['model' => new CalendarEvent($base)]);

        return $this->finder->suggestions(
            $user, max(15, (int) $start->diffInMinutes($end)), $start->toDateString(), $start->hour * 60 + $start->minute,
            ['until' => $limits['until'], 'allowed' => $limits['allowed']]
        );
    }

    private function assertTimes(Carbon $start, Carbon $end): void
    {
        if ($end->lte($start)) {
            throw ValidationException::withMessages(['end_at' => ['The end time must be after the start time.']]);
        }
    }

    /** Minutes of the day an end falls on; midnight of the next day is 1440. */
    private function endMinute(Carbon $start, Carbon $end): int
    {
        return $end->toDateString() > $start->toDateString() ? 1440 : $end->hour * 60 + $end->minute;
    }

    private function sameDay(Carbon $a, Carbon $b): bool
    {
        return $a->toDateString() === $b->toDateString()
            || ($b->format('H:i') === '00:00' && $b->copy()->subDay()->toDateString() === $a->toDateString());
    }

    private function assertSource(User $user, array $data): void
    {
        if (empty($data['source_type']) || $data['source_type'] === 'manual') {
            return;
        }
        $model = $data['source_type'] === 'exam' ? Exam::class : Project::class;
        if (empty($data['source_id']) || ! $model::where('user_id', $user->id)->whereKey($data['source_id'])->exists()) {
            throw ValidationException::withMessages(['source_id' => ['The selected exam or project does not exist.']]);
        }
    }
}
