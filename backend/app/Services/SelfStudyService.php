<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\Lesson;
use App\Models\Project;
use App\Models\ProjectTask;
use App\Models\SelfStudyLesson;
use App\Models\SelfStudyPlan;
use App\Models\User;
use App\Support\TimeUtil;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Self study: independent learning that is not necessarily part of an exam or project.
 *
 * A self-study task is ONE calendar_events row (event_type = self_study). The Self Study page, the Timetable and
 * the Calendar all show that same record, and every change goes through the same services the other two views use
 * (CalendarEventService for saving and moving, EventCompletionService for completing), so nothing is duplicated and
 * the three views cannot disagree. Linked progress (exam lesson / project task) only moves when the user linked it.
 */
class SelfStudyService
{
    public const TYPE = 'self_study';

    public const CATEGORIES = ['General learning', 'Reading', 'Coding practice', 'Language learning', 'Research', 'Revision', 'Other'];

    private const HISTORY = ['Rescheduled', 'Cancelled'];

    public function __construct(
        private CalendarEventService $events,
        private CalendarService $calendar,
        private TimetableService $timetable,
        private EventCompletionService $completion,
        private FreeSlotFinderService $finder,
    ) {
    }

    // ------------------------------------------------------------------ reading

    public function find(User $user, int $id): CalendarEvent
    {
        return CalendarEvent::where('user_id', $user->id)->where('event_type', self::TYPE)->findOrFail($id);
    }

    /**
     * @param  array{status?:string,priority?:string,period?:string,sort?:string,direction?:string}  $f
     * @return array{tasks:array<int,array<string,mixed>>,summary:array<string,mixed>}
     */
    public function list(User $user, array $f = []): array
    {
        $now = $this->finder->nowLocal($user);
        $events = CalendarEvent::where('user_id', $user->id)->where('event_type', self::TYPE)->where('status', '!=', 'Cancelled')->get()
            ->filter(fn (CalendarEvent $e) => $this->matches($e, $f, $now));

        $events = $this->sorted($events, $f['sort'] ?? 'date', $f['direction'] ?? null);
        $conflicts = $this->conflictMap($user, $events);

        return [
            'tasks' => $events->map(fn (CalendarEvent $e) => $this->present($e, $conflicts[$e->id] ?? null))->values()->all(),
            'summary' => $this->summary($user),
        ];
    }

    /** @return array<string, mixed> */
    public function summary(User $user): array
    {
        $active = CalendarEvent::where('user_id', $user->id)->where('event_type', self::TYPE)->whereNotIn('status', self::HISTORY)->get();

        $planned = (int) $active->sum(fn (CalendarEvent $e) => $e->plannedMinutes());
        $done = (int) $active->where('status', 'Completed')->sum(fn (CalendarEvent $e) => $e->plannedMinutes());

        return [
            'total_tasks' => $active->count(),
            'pending_tasks' => $active->whereIn('status', ['Pending', 'In Progress'])->count(),
            'in_progress_tasks' => $active->where('status', 'In Progress')->count(),
            'completed_tasks' => $active->where('status', 'Completed')->count(),
            'missed_tasks' => $active->where('status', 'Missed')->count(),
            'planned_minutes' => $planned,
            'completed_minutes' => $done,
            'planned_hours' => round($planned / 60, 1),
            'completed_hours' => round($done / 60, 1),
            'progress_percent' => $planned > 0 ? round($done / $planned * 100, 1) : 0.0,
        ];
    }

    /** Next open tasks, soonest first. @return array<int, array<string, mixed>> */
    public function upcoming(User $user, int $limit = 5): array
    {
        $now = $this->finder->nowLocal($user)->format('Y-m-d H:i:s');
        $events = CalendarEvent::where('user_id', $user->id)->where('event_type', self::TYPE)
            ->whereIn('status', ['Pending', 'In Progress'])->where('end_at', '>', $now)
            ->orderBy('start_at')->limit($limit)->get();
        $conflicts = $this->conflictMap($user, $events);

        return $events->map(fn (CalendarEvent $e) => $this->present($e, $conflicts[$e->id] ?? null))->all();
    }

    /** Free windows of a day (never in sleep time, never over anything else). */
    public function freeSlots(User $user, string $date, int $minutes = 30): array
    {
        return $this->finder->windowsForRange($user, $date, $date, max(5, $minutes));
    }

    // ------------------------------------------------------------------ writing

    /**
     * @param  array<string, mixed>  $d
     * @return array{task:array<string,mixed>,auto_scheduled:bool,message:string}
     */
    public function create(User $user, array $d): array
    {
        $links = $this->links($user, $d);
        [$start, $end, $minutes, $auto] = $this->timing($d);

        $payload = [
            'title' => $d['title'], 'event_type' => self::TYPE, 'is_fixed' => false, 'category' => $d['category'] ?? 'General learning',
            'priority' => $d['priority'] ?? 'Medium', 'notes' => $d['notes'] ?? null, 'estimated_minutes' => $minutes,
            'confirm_overload' => (bool) ($d['confirm_overload'] ?? false),
        ] + $links;

        if ($auto || ! $start) {
            $payload['auto_schedule'] = true; // the next free slot from that day (and time, when one was given)
            $payload['start_at'] = $d['date'].' '.($start ?? '00:00');
        } else {
            $this->assertNotPast($user, $d['date'], $start);
            $payload['start_at'] = $d['date'].' '.$start;
            $payload['end_at'] = $end === '24:00' ? Carbon::parse($d['date'])->addDay()->format('Y-m-d').' 00:00' : $d['date'].' '.$end;
        }

        // All checks (sleep, fixed events, other work, daily capacity) run as for flexible work, even for a "fixed" task.
        $result = $this->events->create($user, $payload);
        $event = CalendarEvent::findOrFail($result['event']['source_id']);

        if (! empty($d['is_fixed'])) {
            $event->update(['is_fixed' => true]);
        }

        $auto = ! empty($result['auto_scheduled']);

        return [
            'task' => $this->present($event->refresh()),
            'auto_scheduled' => $auto,
            'message' => $auto ? 'Scheduled in the next free slot.' : 'Self-study task added.',
        ];
    }

    /**
     * @param  array<string, mixed>  $d
     * @return array{task:array<string,mixed>,message:string}
     */
    public function update(User $user, CalendarEvent $event, array $d): array
    {
        if (in_array($event->status, self::HISTORY, true)) {
            throw ValidationException::withMessages(['status' => ['This task was rescheduled or cancelled. Edit the current one instead.']]);
        }

        $fields = [];
        foreach (['title', 'category', 'priority', 'is_locked'] as $key) {
            if (array_key_exists($key, $d)) {
                $fields[$key] = $d[$key];
            }
        }
        if (array_key_exists('notes', $d)) {
            $fields['notes'] = $d['notes'];
        }
        if (array_key_exists('is_fixed', $d)) {
            $fields['is_fixed'] = (bool) $d['is_fixed'];
        }

        if (collect(['exam_id', 'lesson_id', 'project_id', 'project_task_id'])->contains(fn ($k) => array_key_exists($k, $d))) {
            if ($event->status === 'Completed') {
                throw ValidationException::withMessages(['lesson_id' => ['Mark the task as not completed before changing what it is linked to.']]);
            }
            $fields += $this->links($user, $d);
        }

        // a new time or a new duration moves the task (same rules and history as moving it anywhere else)
        $move = null;
        if (! empty($d['date']) || ! empty($d['start_time']) || ! empty($d['end_time']) || ! empty($d['estimated_minutes'])) {
            $date = $d['date'] ?? $event->start_at->toDateString();
            $start = $d['start_time'] ?? $event->start_at->format('H:i');
            $minutes = (int) ($d['estimated_minutes'] ?? $event->plannedMinutes());
            $end = $d['end_time'] ?? TimeUtil::fromMinutes(min(1440, TimeUtil::toMinutes($start) + $minutes));
            if (! empty($d['end_time'])) {
                $minutes = TimeUtil::toMinutes($end === '24:00' ? '23:59' : $end) - TimeUtil::toMinutes($start) + ($end === '24:00' ? 1 : 0);
            }
            if ($minutes < 5 || TimeUtil::toMinutes($end === '24:00' ? '23:59' : $end) <= TimeUtil::toMinutes($start)) {
                throw ValidationException::withMessages(['end_time' => ['The end time must be after the start time (at least 5 minutes).']]);
            }

            $current = $event->start_at->toDateString().' '.$event->start_at->format('H:i').'-'.($event->end_at->format('H:i') === '00:00' ? '24:00' : $event->end_at->format('H:i'));
            if ($current !== $date.' '.$start.'-'.$end) {
                $move = ['date' => $date, 'start_time' => $start, 'end_time' => $end];
                $fields['estimated_minutes'] = $minutes;
            }
        }

        if ($fields) {
            $event->update($fields);
        }

        if ($move) {
            $flags = array_intersect_key($d, array_flip(['confirm_overload', 'confirm_locked', 'confirmed']));
            $result = $this->timetable->update($user, 'event', $event->refresh(), $move + $flags);
            $event = CalendarEvent::findOrFail($result['entry']['source_id'] ?? $event->id);
        }

        return ['task' => $this->present($event->refresh()), 'message' => 'Saved.'];
    }

    public function delete(User $user, CalendarEvent $event): void
    {
        DB::transaction(function () use ($event) {
            if ($event->status === 'Completed') {
                $this->completion->uncomplete($event); // linked progress is reversed before the task disappears
            }
            $event->delete();
        });
    }

    // ------------------------------------------------------------------ complete / uncomplete / miss / reschedule

    /** @return array<string, mixed> */
    public function complete(User $user, CalendarEvent $event): array
    {
        $r = $this->timetable->complete($user, 'event', $event);

        return ['message' => $r['message'], 'task' => $this->present($event->refresh()), 'progress' => $r['progress']];
    }

    /** @return array<string, mixed> */
    public function uncomplete(User $user, CalendarEvent $event): array
    {
        $r = $this->timetable->uncomplete($user, 'event', $event);

        return ['message' => $r['message'], 'task' => $this->present($event->refresh()), 'progress' => $r['progress']];
    }

    /** @return array<string, mixed> */
    public function miss(User $user, CalendarEvent $event, bool $redistribute = false): array
    {
        $r = $this->timetable->miss($user, 'event', $event, $redistribute);
        $current = CalendarEvent::find($r['entry']['source_id'] ?? $event->id) ?? $event;

        return ['message' => $r['message'], 'task' => $this->present($current->refresh()), 'progress' => $r['progress'], 'redistribution' => $r['redistribution'] ?? null];
    }

    /**
     * @param  array{scheduled_date:string,start_time:string,end_time:string,confirm_overload?:bool,confirm_locked?:bool}  $d
     * @return array<string, mixed>
     */
    public function reschedule(User $user, CalendarEvent $event, array $d): array
    {
        $r = $this->timetable->reschedule($user, 'event', $event, $d);
        $current = CalendarEvent::findOrFail($r['entry']['source_id'] ?? $event->id);

        return ['message' => $r['message'], 'task' => $this->present($current->refresh()), 'progress' => $r['progress'], 'previous_task_id' => $event->id];
    }

    // ------------------------------------------------------------------ presenting

    /**
     * @param  array{has_conflict?:bool,conflicts_with?:array}|null  $conflict
     * @return array<string, mixed>
     */
    public function present(CalendarEvent $e, ?array $conflict = null): array
    {
        $item = $this->calendar->fromEvent($e);
        $minutes = $e->plannedMinutes();
        $done = $e->status === 'Completed';

        $lesson = $e->lesson_id ? Lesson::with('exam')->find($e->lesson_id) : null;
        $task = $e->project_task_id ? ProjectTask::with('project')->find($e->project_task_id) : null;
        $plan = $e->self_study_plan_id ? SelfStudyPlan::find($e->self_study_plan_id) : null;
        $planLesson = $e->self_study_lesson_id ? SelfStudyLesson::find($e->self_study_lesson_id) : null;
        $exam = $lesson?->exam ?? ($e->source_type === 'exam' && $e->source_id ? Exam::find($e->source_id) : null);
        $project = $task?->project ?? ($e->source_type === 'project' && $e->source_id ? Project::find($e->source_id) : null);
        $open = in_array($e->status, ['Pending', 'In Progress'], true);

        return [
            'id' => $e->id,
            'entry_id' => 'event-'.$e->id,
            'title' => $e->title,
            'description' => $e->notes,
            'notes' => $e->notes,
            'event_type' => self::TYPE,
            'label' => 'SELF STUDY',
            'category' => $item['category'],                       // calendar category: self_study
            'study_category' => $e->category ?? 'General learning',
            'origin' => $e->generation_type === 'automatic' ? 'AUTO' : 'MANUAL',
            'generation_type' => $e->generation_type,
            'date' => $item['date'],
            'start_time' => $item['start_time'],
            'end_time' => $item['end_time'],
            'start_at' => $item['start_at'],
            'end_at' => $item['end_at'],
            'estimated_minutes' => $minutes,
            'completed_minutes' => $done ? $minutes : 0,
            'progress_percent' => $done ? 100 : 0,
            'status' => $e->status,
            'priority' => $e->priority,
            'is_fixed' => (bool) $e->is_fixed,
            'is_locked' => (bool) $e->is_locked,
            'completed_at' => $e->completed_at?->format('Y-m-d H:i'),
            'reschedule_reason' => $item['reschedule_reason'] ?? null,
            'original' => $item['original'] ?? null,
            'rescheduled_from_id' => $e->rescheduled_from_id,
            'linked' => (bool) ($e->lesson_id || $e->project_task_id || $e->self_study_lesson_id),
            'plan' => $plan ? ['id' => $plan->id, 'name' => $plan->name] : null,
            'plan_lesson' => $planLesson ? ['id' => $planLesson->id, 'title' => $planLesson->title] : null,
            'exam' => $exam ? ['id' => $exam->id, 'name' => $exam->name] : null,
            'lesson' => $lesson ? ['id' => $lesson->id, 'title' => $lesson->title] : null,
            'project' => $project ? ['id' => $project->id, 'name' => $project->name] : null,
            'project_task' => $task ? ['id' => $task->id, 'title' => $task->title] : null,
            'has_conflict' => (bool) ($conflict['has_conflict'] ?? false),
            'conflicts_with' => $conflict['conflicts_with'] ?? [],
            'actions' => [
                'can_complete' => $open,
                'can_uncomplete' => $done,
                'can_miss' => $open,
                'can_reschedule' => $open || $e->status === 'Missed',
                'can_edit' => ! in_array($e->status, self::HISTORY, true),
                'can_delete' => true,
            ],
        ];
    }

    // ------------------------------------------------------------------ internals

    /**
     * Start, end, duration and whether the system should find the slot.
     *
     * @return array{0:?string,1:?string,2:int,3:bool}
     */
    private function timing(array $d): array
    {
        $start = $d['start_time'] ?? null;
        $end = $d['end_time'] ?? null;
        $minutes = (int) ($d['estimated_minutes'] ?? 0);
        $auto = (bool) ($d['auto_schedule'] ?? false);

        if ($start && $end) {
            $endMin = $end === '24:00' ? 1440 : TimeUtil::toMinutes($end);
            if ($endMin <= TimeUtil::toMinutes($start)) {
                throw ValidationException::withMessages(['end_time' => ['The end time must be after the start time.']]);
            }
            $minutes = $endMin - TimeUtil::toMinutes($start);
        } elseif ($start && ! $auto) {
            $endMin = TimeUtil::toMinutes($start) + $minutes;
            if ($endMin > 1440) {
                throw ValidationException::withMessages(['estimated_minutes' => ['This task would run past midnight. Choose an earlier start or a shorter duration.']]);
            }
            $end = TimeUtil::fromMinutes($endMin);
        }

        if ($minutes < 5) {
            throw ValidationException::withMessages(['estimated_minutes' => ['The duration must be at least 5 minutes.']]);
        }

        return [$start, $end, $minutes, $auto];
    }

    /**
     * Turns the optional exam / lesson / project / project-task choice into source and link fields.
     * Nothing chosen means nothing is linked, so completing the task never touches exam or project progress.
     *
     * @return array{source_type:string,source_id:?int,lesson_id:?int,project_task_id:?int}
     */
    private function links(User $user, array $d): array
    {
        $examId = $d['exam_id'] ?? null;
        $lessonId = $d['lesson_id'] ?? null;
        $projectId = $d['project_id'] ?? null;
        $taskId = $d['project_task_id'] ?? null;
        $out = ['source_type' => 'manual', 'source_id' => null, 'lesson_id' => null, 'project_task_id' => null];

        if (($examId || $lessonId) && ($projectId || $taskId)) {
            throw ValidationException::withMessages(['exam_id' => ['Link the task to an exam or to a project, not both.']]);
        }

        if ($lessonId) {
            $lesson = Lesson::with('exam')->find($lessonId);
            if (! $lesson || $lesson->exam->user_id !== $user->id) {
                throw ValidationException::withMessages(['lesson_id' => ['The selected lesson does not exist.']]);
            }
            if ($examId && (int) $examId !== (int) $lesson->exam_id) {
                throw ValidationException::withMessages(['lesson_id' => ['That lesson belongs to a different exam.']]);
            }
            $out = ['source_type' => 'exam', 'source_id' => $lesson->exam_id, 'lesson_id' => $lesson->id, 'project_task_id' => null];
        } elseif ($examId) {
            $exam = Exam::where('user_id', $user->id)->find($examId);
            if (! $exam) {
                throw ValidationException::withMessages(['exam_id' => ['The selected exam does not exist.']]);
            }
            $out = ['source_type' => 'exam', 'source_id' => $exam->id, 'lesson_id' => null, 'project_task_id' => null];
        }

        if ($taskId) {
            $task = ProjectTask::with('project')->find($taskId);
            if (! $task || $task->project->user_id !== $user->id) {
                throw ValidationException::withMessages(['project_task_id' => ['The selected project task does not exist.']]);
            }
            if ($projectId && (int) $projectId !== (int) $task->project_id) {
                throw ValidationException::withMessages(['project_task_id' => ['That task belongs to a different project.']]);
            }
            $out = ['source_type' => 'project', 'source_id' => $task->project_id, 'lesson_id' => null, 'project_task_id' => $task->id];
        } elseif ($projectId) {
            $project = Project::where('user_id', $user->id)->find($projectId);
            if (! $project) {
                throw ValidationException::withMessages(['project_id' => ['The selected project does not exist.']]);
            }
            $out = ['source_type' => 'project', 'source_id' => $project->id, 'lesson_id' => null, 'project_task_id' => null];
        }

        return $out;
    }

    private function assertNotPast(User $user, string $date, string $start): void
    {
        if ($date.' '.$start < $this->finder->nowLocal($user)->format('Y-m-d H:i')) {
            throw ValidationException::withMessages(['start_time' => ['That time has already passed. Choose a time from now on.']]);
        }
    }

    private function matches(CalendarEvent $e, array $f, Carbon $now): bool
    {
        if (! empty($f['status']) && $e->status !== $f['status']) {
            return false;
        }
        if (! empty($f['priority']) && $e->priority !== $f['priority']) {
            return false;
        }
        if (! empty($f['plan_id']) && (int) $e->self_study_plan_id !== (int) $f['plan_id']) {
            return false;
        }

        $date = $e->start_at->toDateString();
        if (($f['period'] ?? null) === 'week') {
            return $date >= $now->copy()->startOfWeek()->toDateString() && $date <= $now->copy()->endOfWeek()->toDateString();
        }
        if (($f['period'] ?? null) === 'month') {
            return substr($date, 0, 7) === $now->format('Y-m');
        }

        return true;
    }

    private function sorted(Collection $events, string $sort, ?string $direction): Collection
    {
        $priority = ['High' => 0, 'Medium' => 1, 'Low' => 2];
        $status = ['Pending' => 0, 'In Progress' => 1, 'Missed' => 2, 'Completed' => 3, 'Rescheduled' => 4];
        $key = fn (CalendarEvent $e) => match ($sort) {
            'priority' => [$priority[$e->priority] ?? 1, $e->start_at->timestamp],
            'status' => [$status[$e->status] ?? 5, $e->start_at->timestamp],
            'duration' => [-$e->plannedMinutes(), $e->start_at->timestamp],
            'recent' => [-$e->id, 0],
            default => [$e->start_at->timestamp, $e->id],
        };

        $sorted = $events->sort(fn ($a, $b) => $key($a) <=> $key($b))->values();

        return $direction === 'desc' ? $sorted->reverse()->values() : $sorted;
    }

    /**
     * Which open tasks overlap something else (a fixed event moved over them, for instance).
     *
     * @return array<int, array{has_conflict:bool,conflicts_with:array}> keyed by calendar event id
     */
    private function conflictMap(User $user, Collection $events): array
    {
        $open = $events->whereIn('status', ['Pending', 'In Progress']);
        if ($open->isEmpty()) {
            return [];
        }

        $from = $open->min(fn (CalendarEvent $e) => $e->start_at->toDateString());
        $to = $open->max(fn (CalendarEvent $e) => $e->start_at->toDateString());
        $map = [];

        foreach ($this->calendar->flagConflicts($this->calendar->items($user, $from, $to)) as $item) {
            if ($item['source'] === 'calendar_event' && ! empty($item['has_conflict'])) {
                $map[(int) $item['source_id']] = ['has_conflict' => true, 'conflicts_with' => $item['conflicts_with']];
            }
        }

        return $map;
    }
}
