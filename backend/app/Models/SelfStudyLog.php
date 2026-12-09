<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Progress log of self-study tasks (exam progress logs need an exam, so unlinked self study has its own). */
class SelfStudyLog extends Model
{
    protected $fillable = ['user_id', 'calendar_event_id', 'action', 'old_status', 'new_status', 'metadata'];

    protected function casts(): array
    {
        return ['metadata' => 'array'];
    }

    public static function record(CalendarEvent $event, string $action, ?string $old = null, ?string $new = null, array $metadata = []): self
    {
        return static::create([
            'user_id' => $event->user_id,
            'calendar_event_id' => $event->id,
            'action' => $action,
            'old_status' => $old,
            'new_status' => $new,
            'metadata' => $metadata ?: null,
        ]);
    }
}
