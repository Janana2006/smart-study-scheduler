<?php

namespace Tests\Feature;

use App\Models\Lesson;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\TestCase;

class ExamAndLessonTest extends TestCase
{
    use RefreshDatabase, MakesExams;

    private function examPayload(array $o = []): array
    {
        return array_merge([
            'name' => 'Chemistry Final', 'subject' => 'Chemistry',
            'exam_date' => now()->addDays(40)->toDateString(),
            'study_start_date' => now()->toDateString(),
            'final_revision_days' => 3, 'daily_max_study_hours' => 3,
        ], $o);
    }

    public function test_user_can_create_an_exam(): void
    {
        Sanctum::actingAs($this->makeUser());

        $this->postJson('/api/exams', $this->examPayload())
            ->assertCreated()
            ->assertJsonPath('name', 'Chemistry Final')
            ->assertJsonStructure(['progress' => ['actual_progress', 'expected_progress', 'progress_status', 'days_remaining']]);

        $this->assertDatabaseCount('exams', 1);
    }

    public function test_exam_validation_rules(): void
    {
        Sanctum::actingAs($this->makeUser());

        $this->postJson('/api/exams', $this->examPayload([
            'exam_date' => now()->subDay()->toDateString(),
            'final_revision_days' => 9,
            'daily_max_study_hours' => 0,
        ]))->assertStatus(422)->assertJsonValidationErrors(['exam_date', 'final_revision_days', 'daily_max_study_hours']);
    }

    public function test_user_cannot_access_another_users_exam(): void
    {
        $exam = $this->makeExam($this->makeUser());
        Sanctum::actingAs($this->makeUser());

        $this->getJson("/api/exams/{$exam->id}")->assertForbidden();
        $this->putJson("/api/exams/{$exam->id}", $this->examPayload())->assertForbidden();
        $this->deleteJson("/api/exams/{$exam->id}")->assertForbidden();
        $this->getJson('/api/exams')->assertOk()->assertJsonCount(0);
    }

    public function test_user_can_add_edit_and_delete_a_lesson(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        Sanctum::actingAs($user);

        $id = $this->postJson("/api/exams/{$exam->id}/lessons", [
            'title' => 'Organic Chemistry', 'estimated_minutes' => 90,
            'difficulty' => 'Difficult', 'priority' => 'High',
        ])->assertCreated()->json('id');

        $this->putJson("/api/lessons/{$id}", [
            'title' => 'Organic Chemistry II', 'estimated_minutes' => 120,
            'difficulty' => 'Medium', 'priority' => 'Low',
        ])->assertOk()->assertJsonPath('title', 'Organic Chemistry II');

        $this->assertDatabaseHas('lessons', ['id' => $id, 'estimated_minutes' => 120]);

        $this->deleteJson("/api/lessons/{$id}")->assertNoContent();
        $this->assertDatabaseMissing('lessons', ['id' => $id]);
    }

    public function test_lesson_validation(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        Sanctum::actingAs($user);

        $this->postJson("/api/exams/{$exam->id}/lessons", [
            'title' => '', 'estimated_minutes' => 10, 'difficulty' => 'Hard', 'priority' => 'Urgent',
        ])->assertStatus(422)->assertJsonValidationErrors(['title', 'estimated_minutes', 'difficulty', 'priority']);
    }

    public function test_user_cannot_touch_another_users_lessons(): void
    {
        $lesson = $this->makeLesson($this->makeExam($this->makeUser()));
        Sanctum::actingAs($this->makeUser());

        $this->getJson("/api/lessons/{$lesson->id}")->assertForbidden();
        $this->deleteJson("/api/lessons/{$lesson->id}")->assertForbidden();
        $this->postJson("/api/lessons/{$lesson->id}/complete")->assertForbidden();
    }

    public function test_completing_a_lesson_sets_minutes_status_and_log(): void
    {
        $user = $this->makeUser();
        $lesson = $this->makeLesson($this->makeExam($user), ['estimated_minutes' => 60]);
        Sanctum::actingAs($user);

        $this->postJson("/api/lessons/{$lesson->id}/complete")->assertOk()
            ->assertJsonPath('lesson.status', 'Completed')
            ->assertJsonPath('exam.progress.actual_progress', 100.0);

        $lesson->refresh();
        $this->assertSame(60, $lesson->completed_minutes);
        $this->assertNotNull($lesson->completed_at);
        $this->assertDatabaseHas('progress_logs', ['lesson_id' => $lesson->id, 'action' => 'lesson_completed']);
    }
}
