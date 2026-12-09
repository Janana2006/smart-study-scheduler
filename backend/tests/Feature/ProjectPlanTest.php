<?php

namespace Tests\Feature;

use App\Models\ProjectSession;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesProjects;
use Tests\TestCase;

class ProjectPlanTest extends TestCase
{
    use RefreshDatabase, MakesProjects;

    private function generate($project)
    {
        return $this->postJson("/api/projects/{$project->id}/generate-plan");
    }

    public function test_plan_generation_creates_sessions_of_45_to_90_minutes(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $this->makeTask($project, ['estimated_minutes' => 300, 'priority' => 'High']);
        $this->makeTask($project, ['title' => 'Analysis', 'estimated_minutes' => 200]);
        Sanctum::actingAs($user);

        $this->generate($project)->assertOk()
            ->assertJsonPath('plan.overload_warning', false)
            ->assertJsonStructure(['plan' => ['sessions_created', 'total_planned_minutes', 'available_minutes', 'remaining_minutes', 'overload_warning']]);

        $work = ProjectSession::where('type', 'Work')->get();
        $this->assertGreaterThan(0, $work->count());
        $work->each(function ($s) {
            $this->assertGreaterThanOrEqual(45, $s->estimated_minutes);
            $this->assertLessThanOrEqual(90, $s->estimated_minutes);
        });
        $this->assertSame(500, (int) $work->sum('estimated_minutes'));
    }

    public function test_final_days_are_protected_for_review_and_submission(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user, ['final_review_days' => 3]);
        $this->makeTask($project, ['estimated_minutes' => 600]);
        Sanctum::actingAs($user);

        $this->generate($project)->assertOk();

        $deadline = $project->deadline;
        $protectedFrom = $deadline->copy()->subDays(2)->toDateString(); // 3 protected days incl. deadline

        $this->assertSame(0, ProjectSession::where('type', 'Work')->whereDate('scheduled_date', '>=', $protectedFrom)->count());
        $this->assertSame(0, ProjectSession::whereDate('scheduled_date', '>', $deadline->toDateString())->count());
        $this->assertGreaterThan(0, ProjectSession::where('type', 'Final Review')->count());
        $this->assertSame(0, ProjectSession::where('type', 'Final Review')->whereDate('scheduled_date', '<', $protectedFrom)->count());
        $this->assertSame(1, ProjectSession::where('type', 'Submission Prep')->whereDate('scheduled_date', $deadline->toDateString())->count());
    }

    public function test_high_priority_tasks_are_scheduled_first(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $low = $this->makeTask($project, ['title' => 'Low one', 'estimated_minutes' => 100, 'priority' => 'Low']);
        $high = $this->makeTask($project, ['title' => 'High one', 'estimated_minutes' => 100, 'priority' => 'High']);
        Sanctum::actingAs($user);

        $this->generate($project)->assertOk();

        $first = ProjectSession::where('type', 'Work')->orderBy('scheduled_date')->orderBy('start_time')->first();
        $this->assertSame($high->id, $first->project_task_id);
        $this->assertNotSame($low->id, $first->project_task_id);
    }

    public function test_larger_tasks_come_first_when_priority_is_equal(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $this->makeTask($project, ['title' => 'Small', 'estimated_minutes' => 60]);
        $big = $this->makeTask($project, ['title' => 'Big', 'estimated_minutes' => 400]);
        Sanctum::actingAs($user);

        $this->generate($project)->assertOk();

        $first = ProjectSession::where('type', 'Work')->orderBy('scheduled_date')->orderBy('start_time')->first();
        $this->assertSame($big->id, $first->project_task_id);
    }

    public function test_repeated_generation_does_not_duplicate_sessions(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $this->makeTask($project, ['estimated_minutes' => 400]);
        Sanctum::actingAs($user);

        $this->generate($project)->assertOk();
        $first = ProjectSession::count();
        $this->generate($project)->assertOk();
        $this->generate($project)->assertOk();

        $this->assertSame($first, ProjectSession::count());
    }

    public function test_regeneration_preserves_completed_sessions(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project, ['estimated_minutes' => 400]);
        Sanctum::actingAs($user);

        $this->generate($project)->assertOk();
        $session = ProjectSession::where('type', 'Work')->orderBy('scheduled_date')->first();
        $this->postJson("/api/project-sessions/{$session->id}/complete")->assertOk();

        $this->generate($project)->assertOk();

        $this->assertDatabaseHas('project_sessions', ['id' => $session->id, 'status' => 'Completed']);
        // remaining work was re-planned only for what is still undone
        $planned = (int) ProjectSession::where('project_task_id', $task->id)->whereIn('status', ['Pending', 'Completed'])->sum('estimated_minutes');
        $this->assertSame(400, $planned);
    }

    public function test_never_exceeds_daily_target_hours(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user, ['daily_target_hours' => 2]);
        $this->makeTask($project, ['estimated_minutes' => 900]);
        Sanctum::actingAs($user);

        $this->generate($project)->assertOk();

        ProjectSession::query()->selectRaw('scheduled_date, SUM(estimated_minutes) as total')
            ->groupBy('scheduled_date')->get()
            ->each(fn ($row) => $this->assertLessThanOrEqual(120, (int) $row->total));
    }

    public function test_overloaded_plan_returns_warning(): void
    {
        $user = $this->makeProjectUser();
        // 1 protected day (the deadline) -> work days today..+4 = 5 days x 60 min = 300 min available
        $project = $this->makeProject($user, [
            'deadline' => now()->addDays(5)->toDateString(),
            'final_review_days' => 1,
            'daily_target_hours' => 1,
        ]);
        $this->makeTask($project, ['estimated_minutes' => 600]);
        Sanctum::actingAs($user);

        $response = $this->generate($project)->assertOk()
            ->assertJsonPath('plan.overload_warning', true)
            ->assertJsonPath('project.progress.overload_warning', true);

        $this->assertGreaterThan(0, $response->json('plan.remaining_minutes'));
        $this->assertNotNull($response->json('plan.overload_message'));
    }

    public function test_missed_tasks_are_not_planned_until_rescheduled(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project, ['estimated_minutes' => 120, 'status' => 'Missed']);
        Sanctum::actingAs($user);

        $this->generate($project)->assertOk();
        $this->assertSame(0, ProjectSession::where('project_task_id', $task->id)->count());

        $this->postJson("/api/project-tasks/{$task->id}/reschedule", ['due_date' => now()->addDays(10)->toDateString()])->assertOk();
        $this->generate($project)->assertOk();
        $this->assertSame(120, (int) ProjectSession::where('project_task_id', $task->id)->sum('estimated_minutes'));
    }

    public function test_full_flow_complete_a_planned_session_and_see_progress_update(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $this->makeTask($project, ['estimated_minutes' => 200]);
        Sanctum::actingAs($user);

        $this->generate($project)->assertOk();
        $session = ProjectSession::where('type', 'Work')->orderBy('scheduled_date')->first();

        $this->postJson("/api/project-sessions/{$session->id}/complete")
            ->assertOk()
            ->assertJsonPath('project.progress.completed_minutes', $session->estimated_minutes);

        $this->getJson("/api/projects/{$project->id}")
            ->assertOk()
            ->assertJsonPath('progress.completed_minutes', $session->estimated_minutes)
            ->assertJsonPath('progress.completed_sessions', 1);
    }
}
