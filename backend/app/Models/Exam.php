<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Exam extends Model
{
    protected $fillable = [
        'user_id', 'name', 'subject', 'exam_date', 'exam_time',
        'study_start_date', 'final_revision_days', 'daily_max_study_hours',
    ];

    protected function casts(): array
    {
        return [
            'exam_date' => 'date',
            'study_start_date' => 'date',
            'final_revision_days' => 'integer',
            'daily_max_study_hours' => 'float',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function lessons(): HasMany
    {
        return $this->hasMany(Lesson::class);
    }

    public function studySessions(): HasMany
    {
        return $this->hasMany(StudySession::class);
    }

    public function progressLogs(): HasMany
    {
        return $this->hasMany(ProgressLog::class);
    }
}
