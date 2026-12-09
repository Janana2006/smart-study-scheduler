<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProjectSession extends Model
{
    protected $fillable = [
        'project_id', 'project_task_id', 'type', 'title', 'scheduled_date', 'start_time',
        'end_time', 'estimated_minutes', 'status', 'completed_at',
        'is_fixed', 'is_locked', 'rescheduled_from_id', 'reschedule_reason',
        'original_scheduled_date', 'original_start_time', 'original_end_time',
    ];

    protected function casts(): array
    {
        return [
            'scheduled_date' => 'date',
            'estimated_minutes' => 'integer',
            'completed_at' => 'datetime',
            'is_fixed' => 'boolean',
            'is_locked' => 'boolean',
            'original_scheduled_date' => 'date',
        ];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function task(): BelongsTo
    {
        return $this->belongsTo(ProjectTask::class, 'project_task_id');
    }
}
