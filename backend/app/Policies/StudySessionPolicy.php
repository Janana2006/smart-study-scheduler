<?php

namespace App\Policies;

use App\Models\StudySession;
use App\Models\User;

class StudySessionPolicy
{
    public function view(User $user, StudySession $session): bool
    {
        return $user->id === $session->exam->user_id;
    }

    public function update(User $user, StudySession $session): bool
    {
        return $this->view($user, $session);
    }
}
