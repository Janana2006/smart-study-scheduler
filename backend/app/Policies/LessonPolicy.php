<?php

namespace App\Policies;

use App\Models\Lesson;
use App\Models\User;

class LessonPolicy
{
    public function view(User $user, Lesson $lesson): bool
    {
        return $user->id === $lesson->exam->user_id;
    }

    public function update(User $user, Lesson $lesson): bool
    {
        return $this->view($user, $lesson);
    }

    public function delete(User $user, Lesson $lesson): bool
    {
        return $this->view($user, $lesson);
    }
}
