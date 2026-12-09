<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A self-study goal such as "Master Java in 2 months": an end date, hours per day and a list of lessons. */
class SelfStudyPlan extends Model
{
    protected $fillable = ['user_id', 'name', 'description', 'category', 'priority', 'start_date', 'end_date', 'daily_hours', 'status'];

    protected function casts(): array
    {
        return ['start_date' => 'date', 'end_date' => 'date', 'daily_hours' => 'float'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function lessons(): HasMany
    {
        return $this->hasMany(SelfStudyLesson::class, 'plan_id')->orderBy('display_order')->orderBy('id');
    }

    /** The generated and manual sessions of this plan (calendar_events rows). */
    public function sessions(): HasMany
    {
        return $this->hasMany(CalendarEvent::class, 'self_study_plan_id');
    }

    public function dailyMinutes(): int
    {
        return (int) floor($this->daily_hours * 60);
    }
}
