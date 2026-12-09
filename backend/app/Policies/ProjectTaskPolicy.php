<?php

namespace App\Policies;

use App\Models\ProjectTask;
use App\Models\User;

class ProjectTaskPolicy
{
    public function view(User $user, ProjectTask $task): bool
    {
        return $user->id === $task->project->user_id;
    }

    public function update(User $user, ProjectTask $task): bool
    {
        return $this->view($user, $task);
    }

    public function delete(User $user, ProjectTask $task): bool
    {
        return $this->view($user, $task);
    }
}
