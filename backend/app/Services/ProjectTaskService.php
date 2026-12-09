<?php

namespace App\Services;

use App\Models\Project;
use App\Models\ProjectProgressLog;
use App\Models\ProjectSession;
use App\Models\ProjectTask;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ProjectTaskService
{
    /** A task's due date must not fall after the project deadline. */
    public function assertDueDate(Project $project, ?string $dueDate): void
    {
        if ($dueDate && $dueDate > $project->deadline->toDateString()) {
            throw ValidationException::withMessages(['due_date' => ['The due date cannot be after the project deadline.']]);
        }
    }

    public function complete(ProjectTask $task): ProjectTask
    {
        return DB::transaction(function () use ($task) {
            $task = $this->lock($task);

            if ($task->status === 'Completed') {
                return $task;
            }

            $old = $task->status;
            $task->update([
                'completed_minutes' => $task->estimated_minutes,
                'status' => 'Completed',
                'completed_at' => now(),
            ]);

            // the work is done, so cancel what is still planned for this task
            $task->sessions()->where('status', 'Pending')->update(['status' => 'Skipped']);

            ProjectProgressLog::record($task->project, 'task_completed', $task, null, $old, 'Completed');

            return $task->refresh();
        });
    }

    public function uncomplete(ProjectTask $task): ProjectTask
    {
        return DB::transaction(function () use ($task) {
            $task = $this->lock($task);

            if ($task->status !== 'Completed') {
                throw ValidationException::withMessages(['status' => ['Only completed tasks can be uncompleted.']]);
            }

            // Minutes that are genuinely backed by completed sessions stay; the rest is removed.
            $done = $task->sessions()->where('status', 'Completed')->orderByDesc('scheduled_date')->orderByDesc('start_time')->get();
            $sum = (int) $done->sum('estimated_minutes');
            foreach ($done as $session) {
                if ($sum < $task->estimated_minutes) {
                    break;
                }
                $session->update(['status' => 'Pending', 'completed_at' => null]);
                $sum -= $session->estimated_minutes;
            }

            // sessions cancelled by completing the task come back if they are still in the future
            $task->sessions()->where('status', 'Skipped')->whereDate('scheduled_date', '>=', today()->toDateString())
                ->update(['status' => 'Pending']);

            $task->completed_minutes = max(0, $sum);
            $task->status = 'Not started';
            $task->completed_at = null;
            $task->syncStatus();
            $task->save();

            ProjectProgressLog::record($task->project, 'task_uncompleted', $task, null, 'Completed', $task->status, [
                'completed_minutes' => $task->completed_minutes,
            ]);

            return $task->refresh();
        });
    }

    public function miss(ProjectTask $task): ProjectTask
    {
        return DB::transaction(function () use ($task) {
            $task = $this->lock($task);

            if ($task->status === 'Completed') {
                throw ValidationException::withMessages(['status' => ['A completed task cannot be marked as missed. Uncomplete it first.']]);
            }

            $old = $task->status;
            $task->update(['status' => 'Missed', 'completed_at' => null]);
            ProjectProgressLog::record($task->project, 'task_missed', $task, null, $old, 'Missed');

            return $task->refresh();
        });
    }

    public function reschedule(ProjectTask $task, string $dueDate): ProjectTask
    {
        return DB::transaction(function () use ($task, $dueDate) {
            $task = $this->lock($task);

            if ($task->status === 'Completed') {
                throw ValidationException::withMessages(['status' => ['A completed task cannot be rescheduled.']]);
            }

            $this->assertDueDate($task->project, $dueDate);

            $old = $task->status;
            $previous = $task->due_date?->toDateString();

            $task->due_date = $dueDate;
            $task->status = 'Not started'; // leaves Missed/Skipped; progress decides the real status
            $task->syncStatus();
            $task->save();

            ProjectProgressLog::record($task->project, 'task_rescheduled', $task, null, $old, $task->status, [
                'from' => $previous,
                'to' => $dueDate,
            ]);

            return $task->refresh();
        });
    }

    public function completeSession(ProjectSession $session): ProjectSession
    {
        return DB::transaction(function () use ($session) {
            $session = $this->lockSession($session);

            if ($session->status === 'Completed') {
                return $session; // idempotent
            }

            $old = $session->status;
            $session->update(['status' => 'Completed', 'completed_at' => now()]);

            $task = $session->task;
            if ($task && $session->type === 'Work') {
                $task->completed_minutes = min($task->estimated_minutes, $task->completed_minutes + $session->estimated_minutes);
                if ($task->status === 'Missed') {
                    $task->status = 'Not started'; // work resumed
                }
                $task->syncStatus();
                $task->save();
            }

            ProjectProgressLog::record($session->project, 'session_completed', $task, $session, $old, 'Completed', [
                'minutes' => $session->estimated_minutes,
            ]);

            return $session->refresh();
        });
    }

    public function uncompleteSession(ProjectSession $session): ProjectSession
    {
        return DB::transaction(function () use ($session) {
            $session = $this->lockSession($session);

            if ($session->status !== 'Completed') {
                throw ValidationException::withMessages(['status' => ['Only completed sessions can be uncompleted.']]);
            }

            $session->update(['status' => 'Pending', 'completed_at' => null]);

            $task = $session->task;
            if ($task && $session->type === 'Work') {
                $task->completed_minutes = max(0, $task->completed_minutes - $session->estimated_minutes);
                if ($task->status === 'Completed') {
                    $task->status = 'Not started';
                }
                $task->syncStatus();
                $task->save();
            }

            ProjectProgressLog::record($session->project, 'session_uncompleted', $task, $session, 'Completed', 'Pending', [
                'minutes' => $session->estimated_minutes,
            ]);

            return $session->refresh();
        });
    }

    private function lock(ProjectTask $task): ProjectTask
    {
        return ProjectTask::whereKey($task->id)->lockForUpdate()->with('project')->firstOrFail();
    }

    private function lockSession(ProjectSession $session): ProjectSession
    {
        return ProjectSession::whereKey($session->id)->lockForUpdate()->with(['project', 'task'])->firstOrFail();
    }
}
