<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected $fillable = [
        'name', 'email', 'password',
        'timezone', 'clock_format', 'daily_max_work_hours', 'sleep_start', 'sleep_end',
    ];

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'daily_max_work_hours' => 'float',
        ];
    }

    public function exams(): HasMany
    {
        return $this->hasMany(Exam::class);
    }

    public function projects(): HasMany
    {
        return $this->hasMany(Project::class);
    }

    public function calendarEvents(): HasMany
    {
        return $this->hasMany(CalendarEvent::class);
    }

    /** Settings used by the scheduler, with safe defaults for users created before the settings existed. */
    public function schedulingSettings(): array
    {
        return [
            'timezone' => $this->timezone ?: config('app.timezone'),
            'clock_format' => $this->clock_format ?: '24h',
            'daily_max_work_hours' => (float) ($this->daily_max_work_hours ?: config('scheduling.default_daily_max_work_hours')),
            'sleep_start' => substr((string) ($this->sleep_start ?: config('scheduling.sleep_start')), 0, 5),
            'sleep_end' => substr((string) ($this->sleep_end ?: config('scheduling.sleep_end')), 0, 5),
        ];
    }
}
