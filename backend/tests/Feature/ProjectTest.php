<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\Concerns\MakesProjects;
use Tests\TestCase;

class ProjectTest extends TestCase
{
    use RefreshDatabase, MakesProjects, MakesExams;

    private function payload(array $o = []): array
    {
        return array_merge([
            'name' => 'Machine Learning Thesis', 'description' => 'Final MSc project',
            'project_type' => 'Dissertation',
            'start_date' => now()->toDateString(), 'deadline' => now()->addDays(60)->toDateString(),
            'daily_target_hours' => 3, 'priority' => 'High',
        ], $o);
    }

    public function test_user_can_create_a_project(): void
    {
        Sanctum::actingAs($this->makeProjectUser());

        $this->postJson('/api/projects', $this->payload())
            ->assertCreated()
            ->assertJsonPath('name', 'Machine Learning Thesis')
            ->assertJsonPath('status', 'Active')
            ->assertJsonPath('final_review_days', 2)
            ->assertJsonStructure(['progress' => ['actual_progress', 'expected_progress', 'progress_status', 'days_remaining']]);

        $this->assertDatabaseCount('projects', 1);
    }

    public function test_project_validation_rules(): void
    {
        Sanctum::actingAs($this->makeProjectUser());

        $this->postJson('/api/projects', $this->payload([
            'name' => '', 'deadline' => now()->subDay()->toDateString(),
            'daily_target_hours' => 0, 'priority' => 'Urgent', 'final_review_days' => 5,
        ]))->assertStatus(422)->assertJsonValidationErrors(['name', 'deadline', 'daily_target_hours', 'priority', 'final_review_days']);

        $this->postJson('/api/projects', $this->payload([
            'start_date' => now()->addDays(70)->toDateString(),
        ]))->assertStatus(422)->assertJsonValidationErrors('start_date');
    }

    public function test_user_can_view_update_and_delete_own_project(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        Sanctum::actingAs($user);

        $this->getJson("/api/projects/{$project->id}")->assertOk()->assertJsonPath('name', 'MSc Dissertation');

        $this->putJson("/api/projects/{$project->id}", $this->payload(['name' => 'Renamed', 'status' => 'On hold']))
            ->assertOk()->assertJsonPath('name', 'Renamed')->assertJsonPath('status', 'On hold');

        $this->deleteJson("/api/projects/{$project->id}")->assertNoContent();
        $this->assertDatabaseMissing('projects', ['id' => $project->id]);
    }

    public function test_user_cannot_access_another_users_project(): void
    {
        $project = $this->makeProject($this->makeProjectUser());
        $this->makeTask($project);
        Sanctum::actingAs($this->makeProjectUser());

        $this->getJson("/api/projects/{$project->id}")->assertForbidden();
        $this->putJson("/api/projects/{$project->id}", $this->payload())->assertForbidden();
        $this->deleteJson("/api/projects/{$project->id}")->assertForbidden();
        $this->getJson("/api/projects/{$project->id}/tasks")->assertForbidden();
        $this->postJson("/api/projects/{$project->id}/tasks", ['title' => 'x', 'estimated_minutes' => 30, 'priority' => 'Low'])->assertForbidden();
        $this->postJson("/api/projects/{$project->id}/generate-plan")->assertForbidden();
        $this->getJson('/api/projects')->assertOk()->assertJsonCount(0);
    }

    public function test_guests_cannot_reach_project_routes(): void
    {
        $this->getJson('/api/projects')->assertUnauthorized();
    }

    public function test_exam_and_project_records_stay_separate(): void
    {
        $user = $this->makeProjectUser();
        $this->makeProject($user);
        $exam = $this->makeExam($user);
        Sanctum::actingAs($user);

        $this->getJson('/api/projects')->assertOk()->assertJsonCount(1)->assertJsonPath('0.name', 'MSc Dissertation');
        $this->getJson('/api/exams')->assertOk()->assertJsonCount(1)->assertJsonPath('0.id', $exam->id);
        $this->assertDatabaseCount('project_tasks', 0);
        $this->assertDatabaseCount('lessons', 0);
    }

    public function test_deleting_a_project_cascades_to_its_tasks_and_sessions(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project);
        $this->makeProjectSession($project, $task);
        Sanctum::actingAs($user);

        $this->deleteJson("/api/projects/{$project->id}")->assertNoContent();

        $this->assertDatabaseCount('project_tasks', 0);
        $this->assertDatabaseCount('project_sessions', 0);
    }
}
