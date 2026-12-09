<?php

namespace App\Policies;

use App\Models\CalendarEvent;
use App\Models\User;

class CalendarEventPolicy
{
    public function view(User $user, CalendarEvent $event): bool
    {
        return $user->id === $event->user_id;
    }

    public function update(User $user, CalendarEvent $event): bool
    {
        return $this->view($user, $event);
    }

    public function delete(User $user, CalendarEvent $event): bool
    {
        return $this->view($user, $event);
    }
}
