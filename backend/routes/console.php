<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Work that is still not completed 10 minutes after it ended is marked missed and moved to a free slot.
// (Needs the standard Laravel scheduler: `php artisan schedule:work` locally, or the usual cron entry on a server.)
\Illuminate\Support\Facades\Schedule::command('sessions:auto-miss')->everyMinute()->withoutOverlapping();
