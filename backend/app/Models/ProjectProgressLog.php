<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProjectProgressLog extends Model
{
    protected $fillable = [
        'user_id', 'project_id', 'project_task_id', 'project_session_id',
        'action', 'old_status', 'new_status', 'metadata',
    ];

    protected function casts(): array
    {
        return ['metadata' => 'array'];
    }

    public static function record(
        Project $project,
        string $action,
        ?ProjectTask $task = null,
        ?ProjectSession $session = null,
        ?string $old = null,
        ?string $new = null,
        array $metadata = []
    ): self {
        return static::create([
            'user_id' => $project->user_id,
            'project_id' => $project->id,
            'project_task_id' => $task?->id,
            'project_session_id' => $session?->id,
            'action' => $action,
            'old_status' => $old,
            'new_status' => $new,
            'metadata' => $metadata ?: null,
        ]);
    }
}
