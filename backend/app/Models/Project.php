<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Project extends Model
{
    protected $fillable = [
        'user_id', 'name', 'description', 'project_type', 'start_date', 'deadline',
        'daily_target_hours', 'final_review_days', 'priority', 'status',
    ];

    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'deadline' => 'date',
            'daily_target_hours' => 'float',
            'final_review_days' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function tasks(): HasMany
    {
        return $this->hasMany(ProjectTask::class);
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(ProjectSession::class);
    }

    public function progressLogs(): HasMany
    {
        return $this->hasMany(ProjectProgressLog::class);
    }
}
