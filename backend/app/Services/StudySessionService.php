<?php

namespace App\Services;

use App\Models\ProgressLog;
use App\Models\StudySession;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class StudySessionService
{
    public function __construct(
        private TimetableGeneratorService $generator,
        private ConflictResolutionService $resolver,
        private FreeSlotFinderService $finder,
    ) {
    }

    public function complete(StudySession $session): StudySession
    {
        return DB::transaction(function () use ($session) {
            $session = $this->lock($session);

            if ($session->status === 'Completed') {
                return $session; // idempotent: never add minutes twice
            }

            $old = $session->status;
            $session->update(['status' => 'Completed', 'completed_at' => now()]);

            $lesson = $session->lesson;
            if ($lesson && $session->countsTowardLesson()) {
                $wasCompleted = $lesson->status === 'Completed';
                $lesson->completed_minutes = min($lesson->estimated_minutes, $lesson->completed_minutes + $session->estimated_minutes);
                $lesson->syncStatus();
                $lesson->save();

                if (! $wasCompleted && $lesson->status === 'Completed') {
                    $this->generator->generateRevisions($lesson);
                }
            }

            ProgressLog::record($session->exam, 'session_completed', $lesson, $session, $old, 'Completed', [
                'minutes' => $session->estimated_minutes,
            ]);

            return $session->refresh();
        });
    }

    public function uncomplete(StudySession $session): StudySession
    {
        return DB::transaction(function () use ($session) {
            $session = $this->lock($session);

            if ($session->status !== 'Completed') {
                throw ValidationException::withMessages(['status' => ['Only completed sessions can be uncompleted.']]);
            }

            $session->update(['status' => 'Pending', 'completed_at' => null]);

            $lesson = $session->lesson;
            if ($lesson && $session->countsTowardLesson()) {
                $wasCompleted = $lesson->status === 'Completed';
                $lesson->completed_minutes = max(0, $lesson->completed_minutes - $session->estimated_minutes);
                $lesson->syncStatus();
                $lesson->save();

                if ($wasCompleted && $lesson->status !== 'Completed') {
                    // lesson is no longer finished: drop its not-yet-done revision sessions
                    StudySession::where('lesson_id', $lesson->id)->where('type', 'Revision')->where('status', 'Pending')->delete();
                }
            }

            ProgressLog::record($session->exam, 'session_uncompleted', $lesson, $session, 'Completed', 'Pending', [
                'minutes' => $session->estimated_minutes,
            ]);

            return $session->refresh();
        });
    }

    /** Marks a session missed. With $redistribute the missed work is also moved to the next free slot. */
    public function miss(StudySession $session, bool $redistribute = false): StudySession
    {
        $session = DB::transaction(function () use ($session) {
            $session = $this->lock($session);

            if ($session->status === 'Completed') {
                throw ValidationException::withMessages(['status' => ['A completed session cannot be marked as missed. Uncomplete it first.']]);
            }

            $old = $session->status;
            $session->update(['status' => 'Missed', 'completed_at' => null]);
            ProgressLog::record($session->exam, 'session_missed', $session->lesson, $session, $old, 'Missed');

            return $session->refresh();
        });

        if ($redistribute) {
            $now = $this->finder->nowLocal($session->exam->user);
            $result = $this->resolver->postpone($session, ConflictResolutionService::REASON_MISSED, ['from' => \Carbon\Carbon::parse($now->format('Y-m-d H:i'))]);
            $this->lastRedistribution = $result;
            if ($result['status'] === 'moved') {
                return StudySession::with(['exam', 'lesson'])->findOrFail($result['new_id']);
            }
        }

        return $session;
    }

    /** Result of the last redistribution requested through miss(). */
    public ?array $lastRedistribution = null;

    /** Moves the session to a time chosen by the user. History is kept: the original becomes "Rescheduled". */
    public function reschedule(StudySession $session, array $data): StudySession
    {
        $session = $this->lock($session);

        return $this->resolver->reschedule(
            $session, $data['scheduled_date'], $data['start_time'], $data['end_time'],
            ['confirm_overload' => $data['confirm_overload'] ?? false, 'confirm_locked' => $data['confirm_locked'] ?? false]
        )->load(['exam', 'lesson']);
    }

    private function lock(StudySession $session): StudySession
    {
        return StudySession::whereKey($session->id)->lockForUpdate()->with(['exam', 'lesson'])->firstOrFail();
    }
}
