<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\Lesson;
use App\Models\ProgressLog;
use App\Models\ProjectProgressLog;
use App\Models\ProjectTask;
use App\Models\SelfStudyLesson;
use App\Models\SelfStudyLog;
use App\Models\StudySession;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Complete / uncomplete / miss a calendar_events row (a manual task, lecture or fixed event).
 *
 * This is the single place that does it, used by the Timetable API and by the Calendar's event update,
 * so both views change the same record in the same way. A manual task linked to a lesson (exam) or a
 * project task also moves that lesson's / task's completed minutes, exactly like a generated session does.
 */
class EventCompletionService
{
    public function __construct(private TimetableGeneratorService $generator)
    {
    }

    public function complete(CalendarEvent $event): CalendarEvent
    {
        return DB::transaction(function () use ($event) {
            $event = $this->lock($event);

            if ($event->status === 'Completed') {
                return $event; // idempotent: progress is never added twice
            }
            if (in_array($event->status, ['Rescheduled', 'Cancelled'], true)) {
                throw ValidationException::withMessages(['status' => ['A rescheduled or cancelled item cannot be completed.']]);
            }

            $old = $event->status;
            $event->update(['status' => 'Completed', 'completed_at' => now()] + $this->minutesFor($event, true));
            $this->progress($event, +1, $old, 'Completed');
            $this->log($event, 'task_completed', $old, 'Completed');

            return $event->refresh();
        });
    }

    public function uncomplete(CalendarEvent $event): CalendarEvent
    {
        return DB::transaction(function () use ($event) {
            $event = $this->lock($event);

            if ($event->status !== 'Completed') {
                throw ValidationException::withMessages(['status' => ['Only completed items can be uncompleted.']]);
            }

            $event->update(['status' => 'Pending', 'completed_at' => null] + $this->minutesFor($event, false));
            $this->progress($event, -1, 'Completed', 'Pending');
            $this->log($event, 'task_uncompleted', 'Completed', 'Pending');

            return $event->refresh();
        });
    }

    public function miss(CalendarEvent $event): CalendarEvent
    {
        return DB::transaction(function () use ($event) {
            $event = $this->lock($event);

            if ($event->status === 'Completed') {
                throw ValidationException::withMessages(['status' => ['A completed item cannot be marked as missed. Uncomplete it first.']]);
            }
            if (in_array($event->status, ['Rescheduled', 'Cancelled'], true)) {
                throw ValidationException::withMessages(['status' => ['A rescheduled or cancelled item cannot be marked as missed.']]);
            }

            $old = $event->status;
            $event->update(['status' => 'Missed', 'completed_at' => null]);
            $this->log($event, 'task_missed', $old, 'Missed');

            return $event->refresh();
        });
    }

    // ------------------------------------------------------------------ progress

    /** $direction: +1 when completing, -1 when un-completing. */
    private function progress(CalendarEvent $event, int $direction, string $old, string $new): void
    {
        $minutes = $event->minutes();
        $action = $direction > 0 ? 'session_completed' : 'session_uncompleted';
        $meta = ['minutes' => $minutes, 'source' => 'calendar_event', 'calendar_event_id' => $event->id];

        // self-study plan: the lesson of the plan gets the minutes
        if ($event->self_study_lesson_id) {
            $planLesson = SelfStudyLesson::find($event->self_study_lesson_id);
            if ($planLesson) {
                $planLesson->completed_minutes = max(0, min($planLesson->estimated_minutes, $planLesson->completed_minutes + $direction * $minutes));
                $planLesson->syncStatus();
                $planLesson->save();
            }

            return;
        }

        // exam: a linked lesson gets the minutes (only Study / Past Paper count, like generated sessions)
        if ($event->lesson_id && in_array($event->event_type, ['study', 'past_paper', 'self_study'], true)) {
            $lesson = Lesson::with('exam')->find($event->lesson_id);
            if (! $lesson) {
                return;
            }

            $wasCompleted = $lesson->status === 'Completed';
            $lesson->completed_minutes = max(0, min($lesson->estimated_minutes, $lesson->completed_minutes + $direction * $minutes));
            $lesson->syncStatus();
            $lesson->save();

            if ($direction > 0 && ! $wasCompleted && $lesson->status === 'Completed') {
                $this->generator->generateRevisions($lesson);
            }
            if ($direction < 0 && $wasCompleted && $lesson->status !== 'Completed') {
                StudySession::where('lesson_id', $lesson->id)->where('type', 'Revision')->where('status', 'Pending')->delete();
            }

            ProgressLog::record($lesson->exam, $action, $lesson, null, $old, $new, $meta);

            return;
        }

        // project: a linked task gets the minutes
        if ($event->project_task_id && in_array($event->event_type, ['project_work', 'self_study'], true)) {
            $task = ProjectTask::with('project')->find($event->project_task_id);
            if (! $task) {
                return;
            }

            $task->completed_minutes = max(0, min($task->estimated_minutes, $task->completed_minutes + $direction * $minutes));
            if ($direction > 0 && $task->status === 'Missed') {
                $task->status = 'Not started'; // work resumed
            }
            if ($direction < 0 && $task->status === 'Completed') {
                $task->status = 'Not started';
            }
            $task->syncStatus();
            $task->save();

            ProjectProgressLog::record($task->project, $action, $task, null, $old, $new, $meta);
        }
    }

    /** Self study keeps its own completed_minutes (never negative). */
    private function minutesFor(CalendarEvent $event, bool $done): array
    {
        return $event->event_type === 'self_study' ? ['completed_minutes' => $done ? max(0, $event->plannedMinutes()) : 0] : [];
    }

    private function log(CalendarEvent $event, string $action, ?string $old, ?string $new): void
    {
        if ($event->event_type === 'self_study') {
            SelfStudyLog::record($event, $action, $old, $new, ['title' => $event->title, 'minutes' => $event->plannedMinutes(), 'linked' => (bool) ($event->lesson_id || $event->project_task_id || $event->self_study_lesson_id)]);
        }
    }

    private function lock(CalendarEvent $event): CalendarEvent
    {
        return CalendarEvent::whereKey($event->id)->lockForUpdate()->firstOrFail();
    }
}
