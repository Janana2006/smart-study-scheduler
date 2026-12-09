<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CalendarEvent extends Model
{
    /** Always fixed: these are commitments the system may never move on its own. */
    public const FIXED_TYPES = ['lecture', 'exam', 'project_deadline', 'dentist', 'job', 'unavailable', 'meeting'];

    /** Flexible work. A user may still mark one as fixed (is_fixed) or locked (is_locked). */
    public const WORK_TYPES = ['study', 'self_study', 'revision', 'project_work', 'past_paper', 'final_revision', 'final_review', 'project_review'];

    public const TYPES = [...self::FIXED_TYPES, ...self::WORK_TYPES];

    /** Statuses that no longer occupy time. */
    public const FREE_STATUSES = ['Cancelled', 'Rescheduled', 'Missed', 'Skipped'];

    protected $fillable = [
        'user_id', 'event_type', 'title', 'category', 'estimated_minutes', 'completed_minutes', 'generation_type', 'start_at', 'end_at', 'is_fixed', 'is_locked',
        'source_type', 'source_id', 'lesson_id', 'project_task_id', 'self_study_plan_id', 'self_study_lesson_id', 'status', 'priority', 'notes', 'due_date',
        'rescheduled_from_id', 'reschedule_reason', 'original_start_at', 'original_end_at', 'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'start_at' => 'datetime',
            'end_at' => 'datetime',
            'original_start_at' => 'datetime',
            'original_end_at' => 'datetime',
            'completed_at' => 'datetime',
            'due_date' => 'date',
            'is_fixed' => 'boolean',
            'is_locked' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public static function isFixedType(string $type): bool
    {
        return in_array($type, self::FIXED_TYPES, true);
    }

    public static function isWorkType(string $type): bool
    {
        return in_array($type, self::WORK_TYPES, true);
    }

    public function isWork(): bool
    {
        return self::isWorkType($this->event_type);
    }

    public function minutes(): int
    {
        return (int) $this->start_at->diffInMinutes($this->end_at);
    }

    /** Planned length: always the real start-to-end span, so it stays right when the time is edited elsewhere. */
    public function plannedMinutes(): int
    {
        return $this->minutes() ?: (int) $this->estimated_minutes;
    }
}
