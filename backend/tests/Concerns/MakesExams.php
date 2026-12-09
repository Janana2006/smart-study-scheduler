<?php

namespace Tests\Concerns;

use App\Models\Exam;
use App\Models\Lesson;
use App\Models\StudySession;
use App\Models\User;

/** Test helpers that create records through Eloquent (tests only, never seeded in the app). */
trait MakesExams
{
    protected function makeUser(): User
    {
        return User::factory()->create();
    }

    protected function makeExam(User $user, array $overrides = []): Exam
    {
        return Exam::create(array_merge([
            'user_id' => $user->id,
            'name' => 'Physics Final',
            'subject' => 'Physics',
            'exam_date' => now()->addDays(30)->toDateString(),
            'study_start_date' => now()->toDateString(),
            'final_revision_days' => 3,
            'daily_max_study_hours' => 4,
        ], $overrides));
    }

    protected function makeLesson(Exam $exam, array $overrides = []): Lesson
    {
        return Lesson::create(array_merge([
            'exam_id' => $exam->id,
            'title' => 'Mechanics',
            'estimated_minutes' => 120,
            'difficulty' => 'Medium',
            'priority' => 'Medium',
        ], $overrides));
    }

    protected function makeSession(Exam $exam, ?Lesson $lesson = null, array $overrides = []): StudySession
    {
        return StudySession::create(array_merge([
            'exam_id' => $exam->id,
            'lesson_id' => $lesson?->id,
            'type' => 'Study',
            'title' => 'Study: '.($lesson?->title ?? 'General'),
            'scheduled_date' => now()->addDay()->toDateString(),
            'start_time' => '09:00:00',
            'end_time' => '10:00:00',
            'estimated_minutes' => 60,
            'status' => 'Pending',
        ], $overrides));
    }
}
