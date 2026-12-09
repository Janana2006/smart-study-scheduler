<?php

namespace Tests\Feature;

use App\Services\ProjectProgressCalculationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesProjects;
use Tests\TestCase;

class ProjectProgressTest extends TestCase
{
    use RefreshDatabase, MakesProjects;

    /** 20-day window with 10 days elapsed -> expected progress is exactly 50%. */
    private function halfwayProject()
    {
        return $this->makeProject($this->makeProjectUser(), [
            'start_date' => now()->subDays(10)->toDateString(),
            'deadline' => now()->addDays(10)->toDateString(),
        ]);
    }

    private function service(): ProjectProgressCalculationService
    {
        return app(ProjectProgressCalculationService::class);
    }

    public function test_actual_progress_is_calculated_from_task_minutes(): void
    {
        $project = $this->halfwayProject();
        $this->makeTask($project, ['estimated_minutes' => 100, 'completed_minutes' => 50, 'status' => 'In progress']);
        $this->makeTask($project, ['title' => 'B', 'estimated_minutes' => 100]);

        $p = $this->service()->calculate($project->fresh());

        $this->assertSame(25.0, $p['actual_progress']);
        $this->assertSame(200, $p['total_estimated_minutes']);
        $this->assertSame(50, $p['completed_minutes']);
        $this->assertSame(150, $p['remaining_minutes']);
        $this->assertSame(2, $p['total_tasks']);
        $this->assertSame(0, $p['completed_tasks']);
    }

    public function test_expected_progress_is_calculated_from_dates(): void
    {
        $p = $this->service()->calculate($this->halfwayProject());

        $this->assertSame(50.0, $p['expected_progress']);
        $this->assertSame(10, $p['days_remaining']);
    }

    public function test_expected_progress_is_clamped_between_0_and_100(): void
    {
        $user = $this->makeProjectUser();
        $future = $this->makeProject($user, ['start_date' => now()->addDays(5)->toDateString(), 'deadline' => now()->addDays(20)->toDateString()]);
        $past = $this->makeProject($user, ['start_date' => now()->subDays(30)->toDateString(), 'deadline' => now()->subDay()->toDateString()]);

        $this->assertSame(0.0, $this->service()->calculate($future)['expected_progress']);
        $this->assertSame(100.0, $this->service()->calculate($past)['expected_progress']);
    }

    public function test_status_is_ahead_on_track_or_behind(): void
    {
        $project = $this->halfwayProject();
        $task = $this->makeTask($project, ['estimated_minutes' => 100]);

        foreach ([[60, 'Ahead'], [52, 'On Track'], [48, 'On Track'], [40, 'Behind']] as [$done, $expected]) {
            $task->update(['completed_minutes' => $done]);
            $this->assertSame($expected, $this->service()->calculate($project->fresh())['progress_status'], "{$done}% done should be {$expected}");
        }
    }

    public function test_difference_equals_actual_minus_expected(): void
    {
        $project = $this->halfwayProject();
        $this->makeTask($project, ['estimated_minutes' => 100, 'completed_minutes' => 70]);

        $this->assertSame(20.0, $this->service()->calculate($project->fresh())['progress_difference']);
    }

    public function test_no_tasks_gives_no_status_instead_of_behind(): void
    {
        $p = $this->service()->calculate($this->halfwayProject());

        $this->assertNull($p['progress_status']);
        $this->assertSame(0.0, $p['actual_progress']);
    }

    public function test_skipped_tasks_are_excluded_and_overdue_tasks_are_counted(): void
    {
        $project = $this->halfwayProject();
        $this->makeTask($project, ['estimated_minutes' => 100, 'completed_minutes' => 100, 'status' => 'Completed']);
        $this->makeTask($project, ['title' => 'Dropped', 'estimated_minutes' => 400, 'status' => 'Skipped']);
        $this->makeTask($project, ['title' => 'Overdue', 'estimated_minutes' => 100, 'due_date' => now()->subDays(2)->toDateString()]);

        $p = $this->service()->calculate($project->fresh());

        $this->assertSame(200, $p['total_estimated_minutes']);
        $this->assertSame(50.0, $p['actual_progress']);
        $this->assertSame(1, $p['overdue_tasks']);
    }

    public function test_progress_endpoint_returns_calculated_values(): void
    {
        $project = $this->halfwayProject();
        $this->makeTask($project, ['estimated_minutes' => 100, 'completed_minutes' => 50]);
        Sanctum::actingAs($project->user);

        $this->getJson("/api/projects/{$project->id}/progress")
            ->assertOk()
            ->assertJsonPath('actual_progress', 50.0)
            ->assertJsonPath('expected_progress', 50.0)
            ->assertJsonPath('progress_status', 'On Track');
    }
}
