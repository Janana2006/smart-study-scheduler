<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ProgressLog extends Model
{
    protected $fillable = [
        'user_id', 'exam_id', 'lesson_id', 'study_session_id',
        'action', 'old_status', 'new_status', 'metadata',
    ];

    protected function casts(): array
    {
        return ['metadata' => 'array'];
    }

    public static function record(
        Exam $exam,
        string $action,
        ?Lesson $lesson = null,
        ?StudySession $session = null,
        ?string $old = null,
        ?string $new = null,
        array $metadata = []
    ): self {
        return static::create([
            'user_id' => $exam->user_id,
            'exam_id' => $exam->id,
            'lesson_id' => $lesson?->id,
            'study_session_id' => $session?->id,
            'action' => $action,
            'old_status' => $old,
            'new_status' => $new,
            'metadata' => $metadata ?: null,
        ]);
    }
}
