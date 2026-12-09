<?php

/*
|--------------------------------------------------------------------------
| Scheduling defaults
|--------------------------------------------------------------------------
| Wall-clock rules used by FreeSlotFinderService, ConflictResolutionService and
| DailyWorkloadService. All times are "HH:MM" in the user's own timezone
| (sessions are stored as local date + time, so no UTC conversion is applied).
*/
return [
    // Default sleep window (a user can change it in Settings). Nothing is ever scheduled inside it.
    'sleep_start' => '00:00',
    'sleep_end' => '04:00',

    // Minimum gap kept between two work sessions, and around fixed events.
    'break_minutes' => 10,
    'fixed_event_break_minutes' => 15,
    'long_event_minutes' => 180,          // events at least this long get a bigger break around them
    'long_event_break_minutes' => 30,

    // Default maximum amount of planned work per day, per user.
    'default_daily_max_work_hours' => 8,

    // How long an exam blocks time on the exam day when exam_time is set.
    'exam_duration_minutes' => 180,

    // Work that is still Pending / In Progress this many minutes after it ended is marked missed and moved
    // to the next free slot automatically. Only work from the last N days is looked at.
    'auto_miss_grace_minutes' => 10,
    'auto_miss_lookback_days' => 30,

    // How far ahead free slots are searched when there is no deadline.
    'search_horizon_days' => 60,

    // Daily workload thresholds (share of capacity).
    'balanced_max' => 0.70,
    'almost_full_max' => 0.90,
];
