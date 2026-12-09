<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\TestCase;

class StudySessionTest extends TestCase
{
    use RefreshDatabase, MakesExams;

    public function test_user_can_complete_a_session_and_lesson_minutes_update(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        $lesson = $this->makeLesson($exam, ['estimated_minutes' => 120]);
        $session = $this->makeSession($exam, $lesson, ['estimated_minutes' => 60]);
        Sanctum::actingAs($user);

        $this->postJson("/api/study-sessions/{$session->id}/complete")
            ->assertOk()
            ->assertJsonPath('session.status', 'Completed')
            ->assertJsonPath('exam.progress.completed_minutes', 60)
            ->assertJsonPath('exam.progress.actual_progress', 50.0);

        $lesson->refresh();
        $this->assertSame(60, $lesson->completed_minutes);
        $this->assertSame('In progress', $lesson->status);
        $this->assertNotNull($session->fresh()->completed_at);
        $this->assertDatabaseHas('progress_logs', ['study_session_id' => $session->id, 'action' => 'session_completed']);
    }

    public function test_completing_twice_does_not_double_count(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        $lesson = $this->makeLesson($exam, ['estimated_minutes' => 120]);
        $session = $this->makeSession($exam, $lesson, ['estimated_minutes' => 60]);
        Sanctum::actingAs($user);

        $this->postJson("/api/study-sessions/{$session->id}/complete")->assertOk();
        $this->postJson("/api/study-sessions/{$session->id}/complete")->assertOk();

        $this->assertSame(60, $lesson->fresh()->completed_minutes);
    }

    public function test_completed_minutes_never_exceed_estimate_and_lesson_completes(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        $lesson = $this->makeLesson($exam, ['estimated_minutes' => 60]);
        $a = $this->makeSession($exam, $lesson, ['estimated_minutes' => 45]);
        $b = $this->makeSession($exam, $lesson, ['estimated_minutes' => 45, 'start_time' => '11:00:00', 'end_time' => '11:45:00']);
        Sanctum::actingAs($user);

        $this->postJson("/api/study-sessions/{$a->id}/complete")->assertOk();
        $this->postJson("/api/study-sessions/{$b->id}/complete")->assertOk();

        $lesson->refresh();
        $this->assertSame(60, $lesson->completed_minutes);
        $this->assertSame('Completed', $lesson->status);
    }

    public function test_user_can_uncomplete_a_session_and_minutes_are_subtracted(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        $lesson = $this->makeLesson($exam, ['estimated_minutes' => 120]);
        $a = $this->makeSession($exam, $lesson, ['estimated_minutes' => 60]);
        $b = $this->makeSession($exam, $lesson, ['estimated_minutes' => 30, 'start_time' => '11:00:00', 'end_time' => '11:30:00']);
        Sanctum::actingAs($user);

        $this->postJson("/api/study-sessions/{$a->id}/complete")->assertOk();
        $this->postJson("/api/study-sessions/{$b->id}/complete")->assertOk();
        $this->assertSame(90, $lesson->fresh()->completed_minutes);

        $this->postJson("/api/study-sessions/{$a->id}/uncomplete")
            ->assertOk()
            ->assertJsonPath('session.status', 'Pending')
            ->assertJsonPath('exam.progress.completed_minutes', 30);

        $lesson->refresh();
        $this->assertSame(30, $lesson->completed_minutes);
        $this->assertSame('In progress', $lesson->status);
        $this->assertNull($a->fresh()->completed_at);

        $this->postJson("/api/study-sessions/{$b->id}/uncomplete")->assertOk();
        $lesson->refresh();
        $this->assertSame(0, $lesson->completed_minutes);
        $this->assertSame('Not started', $lesson->status);
    }

    public function test_user_can_mark_missed_and_reschedule(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        $lesson = $this->makeLesson($exam);
        $session = $this->makeSession($exam, $lesson);
        Sanctum::actingAs($user);

        $this->postJson("/api/study-sessions/{$session->id}/miss")
            ->assertOk()
            ->assertJsonPath('session.status', 'Missed')
            ->assertJsonPath('exam.progress.missed_sessions', 1)
            ->assertJsonPath('exam.progress.completed_minutes', 0);

        $newDate = now()->addDays(3)->toDateString();
        $this->postJson("/api/study-sessions/{$session->id}/reschedule", [
            'scheduled_date' => $newDate, 'start_time' => '14:00', 'end_time' => '15:00',
        ])->assertOk()
            ->assertJsonPath('session.status', 'Pending')
            ->assertJsonPath('session.scheduled_date', $newDate)
            ->assertJsonPath('session.start_time', '14:00');

        $this->assertDatabaseHas('progress_logs', ['study_session_id' => $session->id, 'action' => 'session_rescheduled']);
    }

    public function test_reschedule_rejects_past_dates_and_dates_after_the_exam(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user, ['exam_date' => now()->addDays(10)->toDateString()]);
        $session = $this->makeSession($exam, $this->makeLesson($exam), ['status' => 'Missed']);
        Sanctum::actingAs($user);

        $this->postJson("/api/study-sessions/{$session->id}/reschedule", [
            'scheduled_date' => now()->subDay()->toDateString(), 'start_time' => '09:00', 'end_time' => '10:00',
        ])->assertStatus(422)->assertJsonValidationErrors('scheduled_date');

        $this->postJson("/api/study-sessions/{$session->id}/reschedule", [
            'scheduled_date' => now()->addDays(11)->toDateString(), 'start_time' => '09:00', 'end_time' => '10:00',
        ])->assertStatus(422)->assertJsonValidationErrors('scheduled_date');
    }

    public function test_user_cannot_touch_another_users_sessions(): void
    {
        $exam = $this->makeExam($this->makeUser());
        $session = $this->makeSession($exam, $this->makeLesson($exam));
        Sanctum::actingAs($this->makeUser());

        foreach (['complete', 'uncomplete', 'miss'] as $action) {
            $this->postJson("/api/study-sessions/{$session->id}/{$action}")->assertForbidden();
        }
        $this->postJson("/api/study-sessions/{$session->id}/reschedule", [
            'scheduled_date' => now()->addDay()->toDateString(), 'start_time' => '09:00', 'end_time' => '10:00',
        ])->assertForbidden();
        $this->getJson("/api/exams/{$exam->id}/study-sessions")->assertForbidden();
    }
}
