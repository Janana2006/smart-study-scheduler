<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProjectTask extends Model
{
    protected $fillable = [
        'project_id', 'title', 'description', 'estimated_minutes', 'completed_minutes',
        'priority', 'status', 'due_date', 'display_order', 'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'estimated_minutes' => 'integer',
            'completed_minutes' => 'integer',
            'display_order' => 'integer',
            'due_date' => 'date',
            'completed_at' => 'datetime',
        ];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(ProjectSession::class);
    }

    public function progressLogs(): HasMany
    {
        return $this->hasMany(ProjectProgressLog::class);
    }

    /**
     * Derive status from completed minutes.
     * Missed / Skipped are explicit states and are left alone unless the caller resets them first.
     */
    public function syncStatus(): void
    {
        $this->completed_minutes = max(0, min((int) $this->completed_minutes, (int) $this->estimated_minutes));

        if (in_array($this->status, ['Missed', 'Skipped'], true)) {
            return;
        }

        if ($this->completed_minutes === 0) {
            $this->status = 'Not started';
            $this->completed_at = null;
        } elseif ($this->completed_minutes < $this->estimated_minutes) {
            $this->status = 'In progress';
            $this->completed_at = null;
        } else {
            $this->status = 'Completed';
            $this->completed_at ??= now();
        }
    }

    public function priorityWeight(): int
    {
        return ['Low' => 1, 'Medium' => 2, 'High' => 3][$this->priority] ?? 2;
    }
}
