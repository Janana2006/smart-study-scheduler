<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Lesson extends Model
{
    protected $fillable = [
        'exam_id', 'title', 'description', 'estimated_minutes', 'completed_minutes',
        'difficulty', 'priority', 'status', 'display_order', 'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'estimated_minutes' => 'integer',
            'completed_minutes' => 'integer',
            'display_order' => 'integer',
            'completed_at' => 'datetime',
        ];
    }

    public function exam(): BelongsTo
    {
        return $this->belongsTo(Exam::class);
    }

    public function studySessions(): HasMany
    {
        return $this->hasMany(StudySession::class);
    }

    public function progressLogs(): HasMany
    {
        return $this->hasMany(ProgressLog::class);
    }

    /** Clamp completed minutes and derive status/completed_at from them. */
    public function syncStatus(): void
    {
        $this->completed_minutes = max(0, min((int) $this->completed_minutes, (int) $this->estimated_minutes));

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

    public function difficultyWeight(): int
    {
        return ['Easy' => 1, 'Medium' => 2, 'Difficult' => 3][$this->difficulty] ?? 2;
    }
}
