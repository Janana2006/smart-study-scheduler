<?php

namespace App\Policies;

use App\Models\ProjectSession;
use App\Models\User;

class ProjectSessionPolicy
{
    public function view(User $user, ProjectSession $session): bool
    {
        return $user->id === $session->project->user_id;
    }

    public function update(User $user, ProjectSession $session): bool
    {
        return $this->view($user, $session);
    }
}
