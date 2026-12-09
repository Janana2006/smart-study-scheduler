<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesProjects;
use Tests\TestCase;

class ProjectTaskTest extends TestCase
{
    use RefreshDatabase, MakesProjects;

    public function test_user_can_create_edit_and_delete_a_task(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        Sanctum::actingAs($user);

        $id = $this->postJson("/api/projects/{$project->id}/tasks", [
            'title' => 'Write methodology', 'estimated_minutes' => 180, 'priority' => 'High',
            'due_date' => now()->addDays(10)->toDateString(),
        ])->assertCreated()->assertJsonPath('status', 'Not started')->json('id');

        $this->putJson("/api/project-tasks/{$id}", [
            'title' => 'Write methodology v2', 'estimated_minutes' => 240, 'priority' => 'Low',
        ])->assertOk()->assertJsonPath('title', 'Write methodology v2');

        $this->assertDatabaseHas('project_tasks', ['id' => $id, 'estimated_minutes' => 240]);
        $this->deleteJson("/api/project-tasks/{$id}")->assertNoContent();
        $this->assertDatabaseMissing('project_tasks', ['id' => $id]);
    }

    public function test_task_validation(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        Sanctum::actingAs($user);

        $this->postJson("/api/projects/{$project->id}/tasks", [
            'title' => '', 'estimated_minutes' => 5, 'priority' => 'Urgent',
        ])->assertStatus(422)->assertJsonValidationErrors(['title', 'estimated_minutes', 'priority']);

        $this->postJson("/api/projects/{$project->id}/tasks", [
            'title' => 'Late', 'estimated_minutes' => 60, 'priority' => 'Low',
            'due_date' => now()->addDays(31)->toDateString(),
        ])->assertStatus(422)->assertJsonValidationErrors('due_date');
    }

    public function test_user_can_complete_a_task(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project, ['estimated_minutes' => 120]);
        $pending = $this->makeProjectSession($project, $task);
        Sanctum::actingAs($user);

        $this->postJson("/api/project-tasks/{$task->id}/complete")
            ->assertOk()
            ->assertJsonPath('task.status', 'Completed')
            ->assertJsonPath('project.progress.completed_minutes', 120)
            ->assertJsonPath('project.progress.actual_progress', 100.0);

        $task->refresh();
        $this->assertSame(120, $task->completed_minutes);
        $this->assertNotNull($task->completed_at);
        $this->assertSame('Skipped', $pending->fresh()->status);
        $this->assertDatabaseHas('project_progress_logs', ['project_task_id' => $task->id, 'action' => 'task_completed']);
    }

    public function test_user_can_uncomplete_a_task(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project, ['estimated_minutes' => 120]);
        $planned = $this->makeProjectSession($project, $task);
        Sanctum::actingAs($user);

        $this->postJson("/api/project-tasks/{$task->id}/complete")->assertOk();
        $this->postJson("/api/project-tasks/{$task->id}/uncomplete")
            ->assertOk()
            ->assertJsonPath('task.status', 'Not started')
            ->assertJsonPath('project.progress.completed_minutes', 0)
            ->assertJsonPath('project.progress.actual_progress', 0.0);

        $task->refresh();
        $this->assertSame(0, $task->completed_minutes);
        $this->assertNull($task->completed_at);
        $this->assertSame('Pending', $planned->fresh()->status); // cancelled session comes back
        $this->assertDatabaseHas('project_progress_logs', ['project_task_id' => $task->id, 'action' => 'task_uncompleted']);
    }

    public function test_only_completed_tasks_can_be_uncompleted(): void
    {
        $user = $this->makeProjectUser();
        $task = $this->makeTask($this->makeProject($user));
        Sanctum::actingAs($user);

        $this->postJson("/api/project-tasks/{$task->id}/uncomplete")->assertStatus(422)->assertJsonValidationErrors('status');
    }

    public function test_user_can_mark_a_task_as_missed_and_it_is_not_counted(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project, ['estimated_minutes' => 100, 'completed_minutes' => 40, 'status' => 'In progress']);
        Sanctum::actingAs($user);

        $this->postJson("/api/project-tasks/{$task->id}/miss")
            ->assertOk()
            ->assertJsonPath('task.status', 'Missed')
            ->assertJsonPath('project.progress.missed_tasks', 1)
            ->assertJsonPath('project.progress.completed_tasks', 0)
            ->assertJsonPath('project.missed_tasks.0.id', $task->id);

        $this->assertDatabaseHas('project_progress_logs', ['project_task_id' => $task->id, 'action' => 'task_missed']);
    }

    public function test_user_can_reschedule_a_missed_task(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project, ['status' => 'Missed']);
        Sanctum::actingAs($user);

        $newDate = now()->addDays(7)->toDateString();
        $this->postJson("/api/project-tasks/{$task->id}/reschedule", ['due_date' => $newDate])
            ->assertOk()
            ->assertJsonPath('task.status', 'Not started')
            ->assertJsonPath('task.due_date', $newDate);

        $this->assertDatabaseHas('project_progress_logs', ['project_task_id' => $task->id, 'action' => 'task_rescheduled']);
    }

    public function test_reschedule_rejects_past_dates_and_dates_after_the_deadline(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project, ['status' => 'Missed']);
        Sanctum::actingAs($user);

        $this->postJson("/api/project-tasks/{$task->id}/reschedule", ['due_date' => now()->subDay()->toDateString()])
            ->assertStatus(422)->assertJsonValidationErrors('due_date');
        $this->postJson("/api/project-tasks/{$task->id}/reschedule", ['due_date' => now()->addDays(40)->toDateString()])
            ->assertStatus(422)->assertJsonValidationErrors('due_date');
    }

    public function test_user_cannot_touch_another_users_tasks(): void
    {
        $task = $this->makeTask($this->makeProject($this->makeProjectUser()));
        Sanctum::actingAs($this->makeProjectUser());

        $this->getJson("/api/project-tasks/{$task->id}")->assertForbidden();
        $this->deleteJson("/api/project-tasks/{$task->id}")->assertForbidden();
        foreach (['complete', 'uncomplete', 'miss'] as $action) {
            $this->postJson("/api/project-tasks/{$task->id}/{$action}")->assertForbidden();
        }
        $this->postJson("/api/project-tasks/{$task->id}/reschedule", ['due_date' => now()->addDay()->toDateString()])->assertForbidden();
    }

    public function test_completing_work_sessions_updates_task_minutes_and_progress(): void
    {
        $user = $this->makeProjectUser();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project, ['estimated_minutes' => 120]);
        $a = $this->makeProjectSession($project, $task, ['estimated_minutes' => 60]);
        $b = $this->makeProjectSession($project, $task, ['estimated_minutes' => 60, 'start_time' => '11:00:00', 'end_time' => '12:00:00']);
        Sanctum::actingAs($user);

        $this->postJson("/api/project-sessions/{$a->id}/complete")->assertOk()
            ->assertJsonPath('project.progress.actual_progress', 50.0);
        $this->assertSame('In progress', $task->fresh()->status);

        $this->postJson("/api/project-sessions/{$b->id}/complete")->assertOk();
        $this->assertSame('Completed', $task->fresh()->status);

        $this->postJson("/api/project-sessions/{$b->id}/uncomplete")->assertOk()
            ->assertJsonPath('project.progress.completed_minutes', 60);
        $this->assertSame('In progress', $task->fresh()->status);
    }
}
