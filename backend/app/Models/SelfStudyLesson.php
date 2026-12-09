<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SelfStudyLesson extends Model
{
    protected $fillable = [
        'plan_id', 'title', 'description', 'estimated_minutes', 'completed_minutes', 'priority', 'status', 'display_order', 'completed_at',
    ];

    protected function casts(): array
    {
        return ['completed_at' => 'datetime'];
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(SelfStudyPlan::class, 'plan_id');
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(CalendarEvent::class, 'self_study_lesson_id');
    }

    public function priorityWeight(): int
    {
        return ['Low' => 1, 'Medium' => 2, 'High' => 3][$this->priority] ?? 2;
    }

    /** Status follows the minutes: nothing done, some done, all done. */
    public function syncStatus(): void
    {
        if ($this->estimated_minutes > 0 && $this->completed_minutes >= $this->estimated_minutes) {
            $this->status = 'Completed';
            $this->completed_at ??= now();
        } elseif ($this->completed_minutes > 0) {
            $this->status = 'In progress';
            $this->completed_at = null;
        } else {
            $this->status = 'Not started';
            $this->completed_at = null;
        }
    }
}
