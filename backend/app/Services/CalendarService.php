<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\Lesson;
use App\Models\Project;
use App\Models\ProjectTask;
use App\Models\SelfStudyLesson;
use App\Models\SelfStudyPlan;
use App\Models\ProjectSession;
use App\Models\StudySession;
use App\Models\User;
use App\Support\TimeUtil;
use Carbon\Carbon;

/** Builds the unified calendar payload: fixed events, generated work, manual work, exams and deadlines. */
class CalendarService
{
    private const CATEGORY = [
        'lecture' => 'lecture', 'exam' => 'exam', 'study' => 'exam_study', 'self_study' => 'self_study', 'revision' => 'exam_revision',
        'final_revision' => 'exam_revision', 'past_paper' => 'past_paper', 'project_work' => 'project_work',
        'project_review' => 'project_review', 'final_review' => 'project_review', 'dentist' => 'fixed_appointment',
        'job' => 'fixed_appointment', 'meeting' => 'fixed_appointment', 'project_deadline' => 'fixed_appointment',
        'unavailable' => 'unavailable',
    ];

    private const STUDY_TYPES = ['Study' => 'study', 'Revision' => 'revision', 'Final Revision' => 'final_revision', 'Past Paper' => 'past_paper'];
    private const PROJECT_TYPES = ['Work' => 'project_work', 'Final Review' => 'final_review', 'Submission Prep' => 'project_review'];

    public function __construct(
        private FreeSlotFinderService $finder,
        private DailyWorkloadService $workload,
    ) {
    }

    /**
     * @param  array<string, mixed>  $filters  type, status, source_type, exam_id, project_id, include_sleep,
     *                                         include_free_slots, include_fixed_events
     */
    public function build(User $user, string $start, string $end, array $filters = []): array
    {
        $items = $this->items($user, $start, $end);
        $items = $this->flagConflicts($items);
        $items = $this->applyFilters($items, $filters);

        $payload = [
            'range' => ['start' => $start, 'end' => $end],
            'timezone' => $user->schedulingSettings()['timezone'],
            'events' => array_values($items),
            'workload' => $this->workload->forRange($user, $start, $end),
        ];

        if ($this->flag($filters['include_sleep'] ?? true)) {
            $payload['sleep_blocks'] = $this->sleepBlocks($user, $start, $end);
        }
        if ($this->flag($filters['include_free_slots'] ?? false)) {
            $payload['free_slots'] = $this->finder->windowsForRange($user, $start, $end, (int) ($filters['min_minutes'] ?? 30));
        }

        return $payload;
    }

    /** Pending and in-progress work plus fixed events from now on. */
    public function upcoming(User $user, int $limit = 20, int $days = 14): array
    {
        $now = $this->finder->nowLocal($user);
        $nowStr = $now->format('Y-m-d H:i');
        $items = $this->items($user, $now->toDateString(), $now->copy()->addDays($days)->toDateString());
        $items = $this->flagConflicts($items);

        $items = array_filter($items, fn ($i) => $i['end_at'] > $nowStr
            && ($i['is_fixed'] || in_array($i['status'], ['Pending', 'In Progress'], true))
            && ! in_array($i['status'], ['Rescheduled', 'Missed', 'Skipped', 'Cancelled', 'Completed'], true));

        usort($items, fn ($a, $b) => $a['start_at'] <=> $b['start_at']);

        return array_slice(array_values($items), 0, $limit);
    }

    public function sleepBlocks(User $user, string $start, string $end): array
    {
        $blocks = [];
        for ($d = Carbon::parse($start); $d->toDateString() <= $end; $d->addDay()) {
            foreach ($this->finder->sleepIntervals($user) as [$s, $e]) {
                $blocks[] = ['date' => $d->toDateString(), 'start_time' => TimeUtil::fromMinutes($s), 'end_time' => TimeUtil::fromMinutes($e)];
            }
        }

        return $blocks;
    }

    // ------------------------------------------------------------------ items

    /** @return array<int, array<string, mixed>> */
    public function items(User $user, string $start, string $end): array
    {
        $items = [];

        StudySession::with(['exam', 'lesson'])
            ->whereHas('exam', fn ($q) => $q->where('user_id', $user->id))
            ->whereDate('scheduled_date', '>=', $start)->whereDate('scheduled_date', '<=', $end)
            ->get()->each(function (StudySession $s) use (&$items) {
                $items[] = $this->fromSession(
                    'study', $s, self::STUDY_TYPES[$s->type] ?? 'study', $s->exam->name,
                    ['exam_id' => $s->exam_id, 'project_id' => null, 'lesson' => $s->lesson ? ['id' => $s->lesson->id, 'title' => $s->lesson->title] : null, 'task' => null],
                    $s->lesson?->priority ?? 'Medium'
                );
            });

        ProjectSession::with(['project', 'task'])
            ->whereHas('project', fn ($q) => $q->where('user_id', $user->id))
            ->whereDate('scheduled_date', '>=', $start)->whereDate('scheduled_date', '<=', $end)
            ->get()->each(function (ProjectSession $s) use (&$items) {
                $items[] = $this->fromSession(
                    'project', $s, self::PROJECT_TYPES[$s->type] ?? 'project_work', $s->project->name,
                    ['exam_id' => null, 'project_id' => $s->project_id, 'lesson' => null, 'task' => $s->task ? ['id' => $s->task->id, 'title' => $s->task->title] : null],
                    $s->task?->priority ?? $s->project->priority
                );
            });

        $from = Carbon::parse($start)->startOfDay();
        $to = Carbon::parse($end)->endOfDay();
        CalendarEvent::where('user_id', $user->id)
            ->where('start_at', '<=', $to)->where('end_at', '>=', $from)
            ->get()->each(function (CalendarEvent $e) use (&$items) {
                $items[] = $this->fromEvent($e);
            });

        Exam::where('user_id', $user->id)->whereDate('exam_date', '>=', $start)->whereDate('exam_date', '<=', $end)->get()->each(function (Exam $e) use (&$items) {
            $startMin = $e->exam_time ? TimeUtil::toMinutes($e->exam_time) : 9 * 60;
            $endMin = min(1440, $startMin + (int) config('scheduling.exam_duration_minutes'));
            $date = $e->exam_date->toDateString();
            $items[] = $this->shape([
                'id' => 'exam-'.$e->id, 'source' => 'exam', 'source_id' => $e->id, 'title' => $e->name.' (exam)',
                'date' => $date, 'start' => $startMin, 'end' => $endMin, 'event_type' => 'exam', 'is_fixed' => true,
                'is_locked' => true, 'status' => 'Pending', 'priority' => 'High', 'exam_id' => $e->id, 'related_name' => $e->name,
            ]);
        });

        Project::where('user_id', $user->id)->whereDate('deadline', '>=', $start)->whereDate('deadline', '<=', $end)->get()->each(function (Project $p) use (&$items) {
            $items[] = $this->shape([
                'id' => 'deadline-'.$p->id, 'source' => 'project', 'source_id' => $p->id, 'title' => $p->name.' (deadline)',
                'date' => $p->deadline->toDateString(), 'start' => 0, 'end' => 1440, 'event_type' => 'project_deadline',
                'is_fixed' => true, 'is_locked' => true, 'status' => 'Pending', 'priority' => $p->priority, 'project_id' => $p->id,
                'related_name' => $p->name, 'all_day' => true,
            ]);
        });

        usort($items, fn ($a, $b) => [$a['start_at'], $a['id']] <=> [$b['start_at'], $b['id']]);

        return $items;
    }

    private function fromSession(string $kind, $s, string $eventType, string $related, array $links, string $priority): array
    {
        $date = $s->scheduled_date->toDateString();

        return $this->shape([
            'id' => $kind.'-'.$s->id,
            'source' => $kind === 'study' ? 'study_session' : 'project_session',
            'source_id' => $s->id, 'title' => $s->title, 'date' => $date,
            'start' => TimeUtil::toMinutes($s->start_time), 'end' => TimeUtil::endMinutes($s->end_time, TimeUtil::toMinutes($s->start_time)),
            'event_type' => $eventType, 'is_fixed' => $s->is_fixed, 'is_locked' => $s->is_locked,
            'status' => $s->status, 'priority' => $priority, 'related_name' => $related,
            'reschedule_reason' => $s->reschedule_reason, 'rescheduled_from_id' => $s->rescheduled_from_id,
            'original' => $s->original_scheduled_date ? [
                'date' => $s->original_scheduled_date->toDateString(),
                'start_time' => substr((string) $s->original_start_time, 0, 5),
                'end_time' => substr((string) $s->original_end_time, 0, 5),
            ] : null,
            'estimated_minutes' => $s->estimated_minutes,
        ] + $links);
    }

    public function fromEvent(CalendarEvent $e): array
    {
        $lesson = $e->lesson_id ? Lesson::find($e->lesson_id) : null;
        $task = $e->project_task_id ? ProjectTask::find($e->project_task_id) : null;
        $plan = $e->self_study_plan_id ? SelfStudyPlan::find($e->self_study_plan_id) : null;
        $planLesson = $e->self_study_lesson_id ? SelfStudyLesson::find($e->self_study_lesson_id) : null;
        $related = $plan?->name;
        if ($plan) {
            // the study plan is the context of this session
        } elseif ($e->source_type === 'exam') {
            $related = Exam::find($e->source_id)?->name;
        } elseif ($e->source_type === 'project') {
            $related = Project::find($e->source_id)?->name;
        }

        return $this->shape([
            'id' => 'event-'.$e->id, 'source' => 'calendar_event', 'source_id' => $e->id, 'title' => $e->title,
            'date' => $e->start_at->toDateString(), 'start_at' => $e->start_at->format('Y-m-d H:i'), 'end_at' => $e->end_at->format('Y-m-d H:i'),
            'start' => $e->start_at->hour * 60 + $e->start_at->minute, 'end' => $e->end_at->hour * 60 + $e->end_at->minute,
            'event_type' => $e->event_type, 'is_fixed' => $e->is_fixed || ! $e->isWork(), 'is_locked' => $e->is_locked,
            'status' => $e->status, 'priority' => $e->priority, 'notes' => $e->notes,
            'exam_id' => $e->source_type === 'exam' ? $e->source_id : null,
            'project_id' => $e->source_type === 'project' ? $e->source_id : null,
            'related_name' => $related, 'due_date' => $e->due_date?->toDateString(),
            'reschedule_reason' => $e->reschedule_reason, 'rescheduled_from_id' => $e->rescheduled_from_id,
            'original' => $e->original_start_at ? [
                'date' => $e->original_start_at->toDateString(),
                'start_time' => $e->original_start_at->format('H:i'),
                'end_time' => $e->original_end_at?->format('H:i'),
            ] : null,
            'source_type' => $e->source_type,
            'study_category' => $e->event_type === 'self_study' ? ($e->category ?? 'General learning') : null,
            'generation_type' => $e->generation_type,
            'completed_minutes' => (int) $e->completed_minutes,
            'plan' => $plan ? ['id' => $plan->id, 'name' => $plan->name] : null,
            'plan_lesson' => $planLesson ? ['id' => $planLesson->id, 'title' => $planLesson->title] : null,
            'lesson' => $lesson ? ['id' => $lesson->id, 'title' => $lesson->title] : null,
            'task' => $task ? ['id' => $task->id, 'title' => $task->title] : null,
        ]);
    }

    /** Common item shape for every source. */
    private function shape(array $a): array
    {
        $date = $a['date'];
        $startAt = $a['start_at'] ?? $date.' '.TimeUtil::fromMinutes($a['start']);
        $endAt = $a['end_at'] ?? ($a['end'] >= 1440 ? Carbon::parse($date)->addDay()->format('Y-m-d').' 00:00' : $date.' '.TimeUtil::fromMinutes($a['end']));
        $type = $a['event_type'];
        $fixed = (bool) ($a['is_fixed'] ?? false);
        $status = $a['status'] ?? 'Pending';
        $locked = (bool) ($a['is_locked'] ?? false);
        $isWork = CalendarEvent::isWorkType($type);

        return [
            'id' => $a['id'],
            'source' => $a['source'],
            'source_id' => $a['source_id'],
            'title' => $a['title'],
            'date' => $date,
            'start_time' => substr($startAt, 11, 5),
            'end_time' => substr($endAt, 11, 5),
            'start_at' => $startAt,
            'end_at' => $endAt,
            'minutes' => max(0, (int) round((strtotime($endAt) - strtotime($startAt)) / 60)),
            'event_type' => $type,
            'category' => self::CATEGORY[$type] ?? 'exam_study',
            'is_fixed' => $fixed,
            'kind' => $fixed ? 'fixed' : 'flexible',
            'is_locked' => $locked,
            'is_work' => $isWork,
            'status' => $status,
            'priority' => $a['priority'] ?? 'Medium',
            'exam_id' => $a['exam_id'] ?? null,
            'project_id' => $a['project_id'] ?? null,
            'related_name' => $a['related_name'] ?? null,
            'lesson' => $a['lesson'] ?? null,
            'task' => $a['task'] ?? null,
            'notes' => $a['notes'] ?? null,
            'due_date' => $a['due_date'] ?? null,
            'estimated_minutes' => $a['estimated_minutes'] ?? null,
            'plan' => $a['plan'] ?? null,
            'plan_lesson' => $a['plan_lesson'] ?? null,
            'study_category' => $a['study_category'] ?? null,
            'generation_type' => $a['generation_type'] ?? null,
            'completed_minutes' => $a['completed_minutes'] ?? null,
            'reschedule_reason' => $a['reschedule_reason'] ?? null,
            'rescheduled_from_id' => $a['rescheduled_from_id'] ?? null,
            'original' => $a['original'] ?? null,
            'all_day' => (bool) ($a['all_day'] ?? false),
            'movable' => $isWork && ! $fixed && ! $locked && in_array($status, ['Pending', 'In Progress'], true),
            'has_conflict' => false,
            'conflicts_with' => [],
        ];
    }

    /** Flexible work that overlaps a fixed event is marked so the UI can show the conflict. */
    public function flagConflicts(array $items): array
    {
        $active = fn ($i) => ! in_array($i['status'], ['Rescheduled', 'Missed', 'Skipped', 'Cancelled', 'Completed'], true) && ! $i['all_day'];
        $fixed = array_values(array_filter($items, fn ($i) => $active($i) && ($i['is_fixed'] || ! $i['is_work'])));

        foreach ($items as &$item) {
            if (! $active($item) || $item['is_fixed'] || ! $item['is_work']) {
                continue;
            }
            foreach ($fixed as $f) {
                if ($f['id'] !== $item['id'] && $f['start_at'] < $item['end_at'] && $f['end_at'] > $item['start_at']) {
                    $item['has_conflict'] = true;
                    $item['conflicts_with'][] = ['id' => $f['id'], 'title' => $f['title']];
                }
            }
        }

        return $items;
    }

    private function applyFilters(array $items, array $f): array
    {
        $list = fn ($v) => is_array($v) ? $v : array_filter(array_map('trim', explode(',', (string) $v)));

        if (! empty($f['type'])) {
            $types = $list($f['type']);
            $items = array_filter($items, fn ($i) => in_array($i['event_type'], $types, true));
        }
        if (! empty($f['status'])) {
            $statuses = $list($f['status']);
            $items = array_filter($items, fn ($i) => in_array($i['status'], $statuses, true));
        }
        if (! empty($f['source_type'])) {
            $sources = $list($f['source_type']);
            $items = array_filter($items, fn ($i) => in_array($i['source'], $sources, true));
        }
        if (! empty($f['exam_id'])) {
            $items = array_filter($items, fn ($i) => $i['exam_id'] === (int) $f['exam_id']);
        }
        if (! empty($f['project_id'])) {
            $items = array_filter($items, fn ($i) => $i['project_id'] === (int) $f['project_id']);
        }
        if (! $this->flag($f['include_fixed_events'] ?? true)) {
            $items = array_filter($items, fn ($i) => ! $i['is_fixed']);
        }

        return $items;
    }

    private function flag(mixed $v): bool
    {
        return filter_var($v, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) ?? (bool) $v;
    }
}
