<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StudySession extends Model
{
    protected $fillable = [
        'exam_id', 'lesson_id', 'type', 'title', 'scheduled_date', 'start_time',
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

    public function exam(): BelongsTo
    {
        return $this->belongsTo(Exam::class);
    }

    public function lesson(): BelongsTo
    {
        return $this->belongsTo(Lesson::class);
    }

    /** Only Study and Past Paper sessions add minutes to a lesson; revisions do not. */
    public function countsTowardLesson(): bool
    {
        return in_array($this->type, ['Study', 'Past Paper'], true);
    }
}
