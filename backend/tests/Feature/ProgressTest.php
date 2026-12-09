<?php

namespace Tests\Feature;

use App\Services\ProgressCalculationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\MakesExams;
use Tests\TestCase;

class ProgressTest extends TestCase
{
    use RefreshDatabase, MakesExams;

    /** Window of 20 days with 10 elapsed -> expected progress is exactly 50%. */
    private function halfwayExam(): array
    {
        $user = $this->makeUser();
        $exam = $this->makeExam($user, [
            'study_start_date' => now()->subDays(10)->toDateString(),
            'exam_date' => now()->addDays(10)->toDateString(),
        ]);

        return [$exam, app(ProgressCalculationService::class)];
    }

    public function test_actual_progress_is_calculated_from_minutes(): void
    {
        [$exam, $service] = $this->halfwayExam();
        $this->makeLesson($exam, ['estimated_minutes' => 100, 'completed_minutes' => 50, 'status' => 'In progress']);
        $this->makeLesson($exam, ['title' => 'B', 'estimated_minutes' => 100]);

        $p = $service->calculate($exam->fresh());

        $this->assertSame(25.0, $p['actual_progress']);
        $this->assertSame(200, $p['total_estimated_minutes']);
        $this->assertSame(50, $p['completed_minutes']);
        $this->assertSame(150, $p['remaining_minutes']);
        $this->assertSame(2, $p['total_lessons']);
        $this->assertSame(0, $p['completed_lessons']);
    }

    public function test_expected_progress_is_calculated_from_dates(): void
    {
        [$exam, $service] = $this->halfwayExam();

        $p = $service->calculate($exam);

        $this->assertSame(50.0, $p['expected_progress']);
        $this->assertSame(10, $p['days_remaining']);
    }

    public function test_status_is_ahead_on_track_or_behind(): void
    {
        [$exam, $service] = $this->halfwayExam();
        $lesson = $this->makeLesson($exam, ['estimated_minutes' => 100]);

        foreach ([[60, 'Ahead'], [52, 'On Track'], [48, 'On Track'], [40, 'Behind']] as [$done, $expected]) {
            $lesson->update(['completed_minutes' => $done]);
            $p = $service->calculate($exam->fresh());
            $this->assertSame($expected, $p['progress_status'], "{$done}% done should be {$expected}");
        }
    }

    public function test_difference_equals_actual_minus_expected(): void
    {
        [$exam, $service] = $this->halfwayExam();
        $this->makeLesson($exam, ['estimated_minutes' => 100, 'completed_minutes' => 70]);

        $p = $service->calculate($exam->fresh());

        $this->assertSame(20.0, $p['progress_difference']);
    }

    public function test_expected_progress_is_clamped_between_0_and_100(): void
    {
        $user = $this->makeUser();
        $future = $this->makeExam($user, [
            'study_start_date' => now()->addDays(5)->toDateString(),
            'exam_date' => now()->addDays(20)->toDateString(),
        ]);
        $this->assertSame(0.0, app(ProgressCalculationService::class)->calculate($future)['expected_progress']);

        $past = $this->makeExam($user, [
            'study_start_date' => now()->subDays(30)->toDateString(),
            'exam_date' => now()->subDays(1)->toDateString(),
        ]);
        $this->assertSame(100.0, app(ProgressCalculationService::class)->calculate($past)['expected_progress']);
    }

    public function test_progress_endpoint_returns_calculated_values(): void
    {
        [$exam] = $this->halfwayExam();
        $this->makeLesson($exam, ['estimated_minutes' => 100, 'completed_minutes' => 50]);
        \Laravel\Sanctum\Sanctum::actingAs($exam->user);

        $this->getJson("/api/exams/{$exam->id}/progress")
            ->assertOk()
            ->assertJsonPath('actual_progress', 50.0)
            ->assertJsonPath('expected_progress', 50.0)
            ->assertJsonPath('progress_status', 'On Track');
    }
}
