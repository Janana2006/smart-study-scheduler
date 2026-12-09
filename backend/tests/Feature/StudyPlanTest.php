<?php

namespace Tests\Feature;

use App\Models\StudySession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\TestCase;

class StudyPlanTest extends TestCase
{
    use RefreshDatabase, MakesExams;

    public function test_plan_generation_creates_sessions(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        $this->makeLesson($exam, ['title' => 'Mechanics', 'estimated_minutes' => 240, 'priority' => 'High']);
        $this->makeLesson($exam, ['title' => 'Optics', 'estimated_minutes' => 120]);
        Sanctum::actingAs($user);

        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")
            ->assertOk()
            ->assertJsonPath('plan.overload_warning', false)
            ->assertJsonStructure(['plan' => ['total_planned_minutes', 'available_minutes', 'remaining_minutes', 'overload_warning']]);

        $this->assertGreaterThan(0, StudySession::where('exam_id', $exam->id)->count());
        // every study session is between 45 and 90 minutes (lessons here are long enough)
        StudySession::where('type', 'Study')->get()->each(function ($s) {
            $this->assertGreaterThanOrEqual(45, $s->estimated_minutes);
            $this->assertLessThanOrEqual(90, $s->estimated_minutes);
        });
    }

    public function test_final_revision_days_are_protected(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user, ['final_revision_days' => 3]);
        $this->makeLesson($exam, ['estimated_minutes' => 300]);
        Sanctum::actingAs($user);

        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();

        $protectedFrom = $exam->exam_date->copy()->subDays(3)->toDateString();
        $this->assertSame(0, StudySession::whereIn('type', ['Study', 'Past Paper', 'Revision'])
            ->whereDate('scheduled_date', '>=', $protectedFrom)->count());
        $this->assertGreaterThan(0, StudySession::where('type', 'Final Revision')->count());
        $this->assertSame(0, StudySession::where('type', 'Final Revision')
            ->whereDate('scheduled_date', '<', $protectedFrom)->count());
        $this->assertSame(0, StudySession::whereDate('scheduled_date', '>=', $exam->exam_date->toDateString())->count());
    }

    public function test_repeated_generation_does_not_duplicate_sessions(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        $this->makeLesson($exam, ['estimated_minutes' => 400]);
        Sanctum::actingAs($user);

        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();
        $first = StudySession::count();
        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();
        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();

        $this->assertSame($first, StudySession::count());
    }

    public function test_regeneration_preserves_completed_sessions(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user);
        $this->makeLesson($exam, ['estimated_minutes' => 400]);
        Sanctum::actingAs($user);

        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();
        $session = StudySession::where('type', 'Study')->orderBy('scheduled_date')->first();
        $this->postJson("/api/study-sessions/{$session->id}/complete")->assertOk();

        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();

        $this->assertDatabaseHas('study_sessions', ['id' => $session->id, 'status' => 'Completed']);
    }

    public function test_never_exceeds_daily_maximum(): void
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user, ['daily_max_study_hours' => 2]);
        $this->makeLesson($exam, ['estimated_minutes' => 900]);
        Sanctum::actingAs($user);

        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();

        StudySession::query()->selectRaw('scheduled_date, SUM(estimated_minutes) as total')
            ->groupBy('scheduled_date')->get()
            ->each(fn ($row) => $this->assertLessThanOrEqual(120, (int) $row->total));
    }

    public function test_overloaded_plan_returns_warning(): void
    {
        $user = $this->makeUser();
        // 1 revision day -> study days: today .. exam-2 (4 days x 60 min = 240 min available)
        $exam = $this->makeExam($user, [
            'exam_date' => now()->addDays(5)->toDateString(),
            'final_revision_days' => 1,
            'daily_max_study_hours' => 1,
        ]);
        $this->makeLesson($exam, ['estimated_minutes' => 600]);
        Sanctum::actingAs($user);

        $response = $this->postJson("/api/exams/{$exam->id}/generate-study-plan")
            ->assertOk()
            ->assertJsonPath('plan.overload_warning', true)
            ->assertJsonPath('exam.progress.overload_warning', true);

        $this->assertGreaterThan(0, $response->json('plan.remaining_minutes'));
    }
}
