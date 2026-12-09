<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\Lesson;
use App\Models\Project;
use App\Models\ProjectProgressLog;
use App\Models\ProjectSession;
use App\Models\SelfStudyPlan;
use App\Models\ProjectTask;
use App\Models\StudySession;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * The daily Timetable view of the SAME records the Calendar shows.
 *
 * There is no timetable table. An entry is a study session, a project session or a calendar event, addressed
 * by the calendar item id: "study-12", "project-5" or "event-9". Every action delegates to the service that
 * already owns that record type, so the Calendar and the Timetable can never disagree and nothing is duplicated.
 */
class TimetableService
{
    public const SOURCES = ['study', 'project', 'event'];

    public function __construct(
        private CalendarService $calendar,
        private CalendarEventService $events,
        private StudySessionService $study,
        private ProjectTaskService $projects,
        private EventCompletionService $completion,
        private ConflictResolutionService $resolver,
        private DailyWorkloadService $workload,
        private FreeSlotFinderService $finder,
        private ProgressCalculationService $examProgress,
        private ProjectProgressCalculationService $projectProgress,
    ) {
    }

    // ------------------------------------------------------------------ the day

    /** @return array<string, mixed> */
    public function day(User $user, string $date): array
    {
        $items = array_values(array_filter(
            $this->calendar->flagConflicts($this->calendar->items($user, $date, $date)),
            fn ($i) => $i['date'] === $date
        ));
        $entries = array_map(fn ($i) => $this->entry($i), $items);

        $timed = array_values(array_filter($entries, fn ($e) => ! $e['all_day']));
        $allDay = array_values(array_filter($entries, fn ($e) => $e['all_day']));

        return [
            'date' => $date,
            'timezone' => $user->schedulingSettings()['timezone'],
            'now' => $this->finder->nowLocal($user)->format('Y-m-d H:i'),
            'entries' => $timed,
            'all_day' => $allDay,
            'sleep_blocks' => $this->calendar->sleepBlocks($user, $date, $date),
            'free_slots' => $this->finder->windowsForRange($user, $date, $date, 30),
            'workload' => $this->workload->forDay($user, $date),
            'summary' => $this->summary($timed),
        ];
    }

    /** One calendar item as a timetable entry: origin label (AUTO / MANUAL / FIXED) and the actions allowed on it. */
    public function entry(array $item): array
    {
        $actionable = in_array($item['source'], ['study_session', 'project_session', 'calendar_event'], true);
        $open = in_array($item['status'], ['Pending', 'In Progress'], true);

        return $item + [
            'origin' => $this->origin($item),
            'actions' => [
                'can_complete' => $actionable && $open,
                'can_uncomplete' => $actionable && $item['status'] === 'Completed',
                'can_miss' => $actionable && $open,
                'can_reschedule' => $actionable && ($open || $item['status'] === 'Missed'),
                'can_edit' => $item['source'] === 'calendar_event' && ! in_array($item['status'], ['Rescheduled', 'Cancelled'], true),
                'can_delete' => $item['source'] === 'calendar_event',
            ],
        ];
    }

    private function origin(array $item): string
    {
        if (in_array($item['source'], ['study_session', 'project_session'], true)) {
            return 'AUTO';
        }
        if ($item['source'] === 'calendar_event' && $item['is_work'] && ! $item['is_fixed']) {
            return ($item['generation_type'] ?? 'manual') === 'automatic' ? 'AUTO' : 'MANUAL';
        }

        return 'FIXED';
    }

    private function summary(array $entries): array
    {
        $count = fn (callable $f) => count(array_filter($entries, $f));
        $minutes = fn (callable $f) => (int) array_sum(array_map(fn ($e) => $e['minutes'], array_filter($entries, $f)));
        $work = fn ($e) => $e['is_work'] && $e['status'] !== 'Rescheduled';

        return [
            'total' => count($entries),
            'auto' => $count(fn ($e) => $e['origin'] === 'AUTO'),
            'manual' => $count(fn ($e) => $e['origin'] === 'MANUAL'),
            'fixed' => $count(fn ($e) => $e['origin'] === 'FIXED'),
            'completed' => $count(fn ($e) => $e['status'] === 'Completed'),
            'missed' => $count(fn ($e) => $e['status'] === 'Missed'),
            'rescheduled' => $count(fn ($e) => $e['status'] === 'Rescheduled'),
            'pending' => $count(fn ($e) => in_array($e['status'], ['Pending', 'In Progress'], true)),
            'planned_minutes' => $minutes(fn ($e) => $work($e) && $e['status'] !== 'Missed'),
            'completed_minutes' => $minutes(fn ($e) => $work($e) && $e['status'] === 'Completed'),
        ];
    }

    // ------------------------------------------------------------------ finding a record

    /** @return array{0:string,1:Model} kind (study|project|event) and the record */
    public function resolve(string $entry): array
    {
        if (preg_match('/^(study|project|event)-(\d+)$/', $entry, $m) !== 1) {
            if (preg_match('/^(exam|deadline)-\d+$/', $entry) === 1) {
                throw ValidationException::withMessages(['entry' => ['Exam dates and project deadlines are managed from the exam or project itself.']]);
            }
            abort(404, 'Timetable entry not found.');
        }

        $id = (int) $m[2];
        $model = match ($m[1]) {
            'study' => StudySession::with(['exam', 'lesson'])->find($id),
            'project' => ProjectSession::with(['project', 'task'])->find($id),
            default => CalendarEvent::find($id),
        };
        abort_if(! $model, 404, 'Timetable entry not found.');

        return [$m[1], $model];
    }

    public function entryId(string $kind, Model $model): string
    {
        return $kind.'-'.$model->getKey();
    }

    /** The shaped entry of a record, read back from the same payload the Calendar uses. */
    public function find(User $user, string $kind, Model $model): ?array
    {
        $date = $this->dateOf($kind, $model);
        $id = $this->entryId($kind, $model);

        foreach ($this->calendar->flagConflicts($this->calendar->items($user, $date, $date)) as $item) {
            if ($item['id'] === $id) {
                return $this->entry($item);
            }
        }

        return null;
    }

    private function dateOf(string $kind, Model $model): string
    {
        return $kind === 'event' ? $model->start_at->toDateString() : $model->scheduled_date->toDateString();
    }

    // ------------------------------------------------------------------ manual tasks

    /**
     * A manual task is a flexible calendar event. It goes through the same checks as one added in the Calendar:
     * never in sleep time, never over a fixed event or other work, daily overload needs confirmation.
     *
     * @param  array<string, mixed>  $d
     * @return array<string, mixed>
     */
    public function createManual(User $user, array $d): array
    {
        $type = $d['event_type'] ?? ($this->defaultType($d));
        $payload = [
            'title' => $d['title'], 'event_type' => $type, 'is_fixed' => false, 'category' => $d['category'] ?? null,
            'priority' => $d['priority'] ?? 'Medium', 'notes' => $d['notes'] ?? null, 'due_date' => $d['due_date'] ?? null,
            'source_type' => $d['source_type'] ?? 'manual', 'source_id' => $d['source_id'] ?? null,
            'lesson_id' => $d['lesson_id'] ?? null, 'project_task_id' => $d['project_task_id'] ?? null,
            'estimated_minutes' => $d['estimated_minutes'] ?? null, 'confirm_overload' => (bool) ($d['confirm_overload'] ?? false),
        ];

        if (! empty($d['start_time']) && ! empty($d['end_time'])) {
            [$payload['start_at'], $payload['end_at']] = $this->span($d['date'], $d['start_time'], $d['end_time']);
            $this->assertNotPast($user, $d['date'], $d['start_time']);
        } else {
            $payload['auto_schedule'] = true; // no time given: the system finds the next free slot from that day
            $payload['start_at'] = $d['date'].' 00:00';
        }

        $result = $this->events->create($user, $payload);
        $event = isset($result['event']['source_id']) ? CalendarEvent::find($result['event']['source_id']) : null;

        return [
            'entry' => $event ? $this->find($user, 'event', $event) : null,
            'auto_scheduled' => (bool) ($result['auto_scheduled'] ?? false),
            'message' => ! empty($result['auto_scheduled']) ? 'Scheduled in the next free slot.' : 'Task added.',
        ];
    }

    private function defaultType(array $d): string
    {
        if (! empty($d['project_task_id']) || ($d['source_type'] ?? null) === 'project') {
            return 'project_work';
        }

        return ! empty($d['lesson_id']) || ($d['source_type'] ?? null) === 'exam' ? 'study' : 'self_study';
    }

    // ------------------------------------------------------------------ edit

    /**
     * Edit an entry. A manual task or calendar event can change its details and time (same rules as the
     * Calendar edit). A generated session can only be locked / unlocked; to move it use reschedule.
     *
     * @param  array<string, mixed>  $d
     * @return array<string, mixed>
     */
    public function update(User $user, string $kind, Model $model, array $d): array
    {
        if ($kind !== 'event') {
            if (! array_key_exists('is_locked', $d)) {
                throw ValidationException::withMessages(['entry' => ['A generated session can only be locked or unlocked here. Use reschedule to move it.']]);
            }
            $model->update(['is_locked' => (bool) $d['is_locked']]);

            return ['entry' => $this->find($user, $kind, $model->refresh()), 'message' => $d['is_locked'] ? 'Locked.' : 'Unlocked.'];
        }

        /** @var CalendarEvent $event */
        $event = $model;
        $data = array_intersect_key($d, array_flip(['title', 'notes', 'priority', 'is_locked', 'due_date', 'confirm_overload', 'confirm_locked', 'confirmed']));

        if (! empty($d['date']) || ! empty($d['start_time']) || ! empty($d['end_time'])) {
            $date = $d['date'] ?? $event->start_at->toDateString();
            $start = $d['start_time'] ?? $event->start_at->format('H:i');
            $end = $d['end_time'] ?? ($event->end_at->format('H:i') === '00:00' ? '24:00' : $event->end_at->format('H:i'));
            [$data['start_at'], $data['end_at']] = $this->span($date, $start, $end);
            $this->assertNotPast($user, $date, $start);
        }

        $result = $this->events->update($event, $data);
        $new = isset($result['event']['source_id']) ? CalendarEvent::find($result['event']['source_id']) : $event->refresh();

        return ['entry' => $new ? $this->find($user, 'event', $new) : null, 'message' => 'Saved.'];
    }

    // ------------------------------------------------------------------ complete / uncomplete / miss / reschedule

    /** @return array<string, mixed> */
    public function complete(User $user, string $kind, Model $model): array
    {
        $done = match ($kind) {
            'study' => $this->study->complete($model),
            'project' => $this->projects->completeSession($model),
            default => $this->completion->complete($model),
        };

        return $this->result($user, $kind, $done, 'Marked as completed.');
    }

    /** @return array<string, mixed> */
    public function uncomplete(User $user, string $kind, Model $model): array
    {
        $done = match ($kind) {
            'study' => $this->study->uncomplete($model),
            'project' => $this->projects->uncompleteSession($model),
            default => $this->completion->uncomplete($model),
        };

        return $this->result($user, $kind, $done, 'Marked as pending again.');
    }

    /** @return array<string, mixed> */
    public function miss(User $user, string $kind, Model $model, bool $redistribute = false): array
    {
        [$done, $redistribution] = $this->missRecord($user, $kind, $model, $redistribute);
        $moved = $redistribute && ($redistribution['status'] ?? null) === 'moved';

        return $this->result($user, $kind, $done, $moved ? 'Marked as missed and moved to the next free slot.' : 'Marked as missed.')
            + ['redistribution' => $redistribution];
    }

    /**
     * Marks a record missed and, with $redistribute, moves it to the next free slot (locked / fixed work stays missed).
     * Shared by the Timetable "Missed" action and the automatic sweep.
     *
     * @return array{0:Model,1:?array} the record that now represents the work, and the redistribution result
     */
    public function missRecord(User $user, string $kind, Model $model, bool $redistribute = false): array
    {
        $redistribution = null;

        if ($kind === 'study') {
            $done = $this->study->miss($model, $redistribute);
            $redistribution = $redistribute ? $this->study->lastRedistribution : null;
        } else {
            $done = $kind === 'project' ? $this->missProjectSession($model) : $this->completion->miss($model);
            if ($redistribute) {
                $now = $this->finder->nowLocal($user);
                $redistribution = $this->resolver->postpone($done, ConflictResolutionService::REASON_MISSED, ['from' => Carbon::parse($now->format('Y-m-d H:i'))]);
                if (($redistribution['status'] ?? null) === 'moved' && isset($redistribution['new_id'])) {
                    $done = $kind === 'project' ? ProjectSession::findOrFail($redistribution['new_id']) : CalendarEvent::findOrFail($redistribution['new_id']);
                }
            }
        }

        return [$done, $redistribution];
    }

    /**
     * Move to a time the user chose. The original is kept as "Rescheduled" (history) and the new record is returned.
     *
     * @param  array{scheduled_date:string,start_time:string,end_time:string,confirm_overload?:bool,confirm_locked?:bool}  $d
     * @return array<string, mixed>
     */
    public function reschedule(User $user, string $kind, Model $model, array $d): array
    {
        $opts = ['confirm_overload' => (bool) ($d['confirm_overload'] ?? false), 'confirm_locked' => (bool) ($d['confirm_locked'] ?? false)];

        if ($kind === 'study') {
            $new = $this->study->reschedule($model, $d);
        } elseif ($kind === 'project') {
            $new = $this->resolver->reschedule($model, $d['scheduled_date'], $d['start_time'], $d['end_time'], $opts);
        } elseif ($model->is_fixed || ! $model->isWork()) {
            // a lecture / fixed event is moved in place, after the user confirms the conflicts it causes
            [$start, $end] = $this->span($d['scheduled_date'], $d['start_time'], $d['end_time']);
            $result = $this->events->update($model, [
                'start_at' => $start, 'end_at' => $end, 'confirmed' => $opts['confirm_locked'], 'conflict_action' => 'move',
            ]);
            $new = CalendarEvent::findOrFail($result['event']['source_id']);
        } else {
            $new = $this->resolver->reschedule($model, $d['scheduled_date'], $d['start_time'], $d['end_time'], $opts);
        }

        return $this->result($user, $kind, $new, 'Rescheduled.') + ['previous_entry_id' => $this->entryId($kind, $model)];
    }

    // ------------------------------------------------------------------ helpers

    /** @return array<string, mixed> */
    private function result(User $user, string $kind, Model $model, string $message): array
    {
        return [
            'message' => $message,
            'entry' => $this->find($user, $kind, $model->refresh()),
            'progress' => $this->progressFor($kind, $model),
        ];
    }

    /** Fresh progress of the exam or project this record belongs to (if any). */
    private function progressFor(string $kind, Model $model): ?array
    {
        $exam = null;
        $project = null;

        if ($kind === 'event' && $model->self_study_plan_id && ($plan = SelfStudyPlan::with('lessons')->find($model->self_study_plan_id))) {
            $p = app(SelfStudyPlanService::class)->progress($plan, Carbon::parse($this->finder->nowLocal($plan->user)->toDateString()));

            return ['type' => 'self_study', 'id' => $plan->id, 'name' => $plan->name]
                + array_intersect_key($p, array_flip(['actual_progress', 'expected_progress', 'progress_status']));
        }

        if ($kind === 'study') {
            $exam = Exam::find($model->exam_id);
        } elseif ($kind === 'project') {
            $project = Project::find($model->project_id);
        } elseif ($model->lesson_id) {
            $exam = Lesson::find($model->lesson_id)?->exam;
        } elseif ($model->project_task_id) {
            $project = ProjectTask::find($model->project_task_id)?->project;
        } elseif ($model->source_type === 'exam' && $model->source_id) {
            $exam = Exam::find($model->source_id);
        } elseif ($model->source_type === 'project' && $model->source_id) {
            $project = Project::find($model->source_id);
        }

        if ($exam) {
            return ['type' => 'exam', 'id' => $exam->id, 'name' => $exam->name] + $this->examProgress->calculate(Exam::find($exam->id));
        }
        if ($project) {
            return ['type' => 'project', 'id' => $project->id, 'name' => $project->name] + $this->projectProgress->calculate(Project::find($project->id));
        }

        return null;
    }

    private function missProjectSession(ProjectSession $session): ProjectSession
    {
        return DB::transaction(function () use ($session) {
            $session = ProjectSession::whereKey($session->id)->lockForUpdate()->with(['project', 'task'])->firstOrFail();

            if ($session->status === 'Completed') {
                throw ValidationException::withMessages(['status' => ['A completed session cannot be marked as missed. Uncomplete it first.']]);
            }
            if ($session->status === 'Rescheduled') {
                throw ValidationException::withMessages(['status' => ['A rescheduled session cannot be marked as missed.']]);
            }

            $old = $session->status;
            $session->update(['status' => 'Missed', 'completed_at' => null]);
            ProjectProgressLog::record($session->project, 'session_missed', $session->task, $session, $old, 'Missed');

            return $session->refresh();
        });
    }

    /** "24:00" is midnight at the end of the day. */
    private function span(string $date, string $start, string $end): array
    {
        $endAt = $end === '24:00' ? Carbon::parse($date)->addDay()->format('Y-m-d').' 00:00' : $date.' '.$end;

        return [$date.' '.$start, $endAt];
    }

    private function assertNotPast(User $user, string $date, string $start): void
    {
        if ($date.' '.$start < $this->finder->nowLocal($user)->format('Y-m-d H:i')) {
            throw ValidationException::withMessages(['start_time' => ['That time has already passed. Choose a time from now on.']]);
        }
    }
}
