<?php

namespace Tests\Concerns;

use App\Models\Project;
use App\Models\ProjectSession;
use App\Models\ProjectTask;
use App\Models\User;

/** Test helpers that create records through Eloquent (tests only, never seeded in the app). */
trait MakesProjects
{
    protected function makeProjectUser(): User
    {
        return User::factory()->create();
    }

    protected function makeProject(User $user, array $overrides = []): Project
    {
        return Project::create(array_merge([
            'user_id' => $user->id,
            'name' => 'MSc Dissertation',
            'description' => 'Final thesis',
            'project_type' => 'Dissertation',
            'start_date' => now()->toDateString(),
            'deadline' => now()->addDays(30)->toDateString(),
            'daily_target_hours' => 4,
            'final_review_days' => 2,
            'priority' => 'High',
            'status' => 'Active',
        ], $overrides));
    }

    protected function makeTask(Project $project, array $overrides = []): ProjectTask
    {
        return ProjectTask::create(array_merge([
            'project_id' => $project->id,
            'title' => 'Literature review',
            'estimated_minutes' => 120,
            'priority' => 'Medium',
        ], $overrides));
    }

    protected function makeProjectSession(Project $project, ?ProjectTask $task = null, array $overrides = []): ProjectSession
    {
        return ProjectSession::create(array_merge([
            'project_id' => $project->id,
            'project_task_id' => $task?->id,
            'type' => 'Work',
            'title' => 'Work: '.($task?->title ?? 'General'),
            'scheduled_date' => now()->addDay()->toDateString(),
            'start_time' => '09:00:00',
            'end_time' => '10:00:00',
            'estimated_minutes' => 60,
            'status' => 'Pending',
        ], $overrides));
    }
}
