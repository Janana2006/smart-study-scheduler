<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\AutoMissService;
use Illuminate\Console\Command;

class AutoMissCommand extends Command
{
    protected $signature = 'sessions:auto-miss';

    protected $description = 'Mark work that was not completed in time as missed and move it to the next free slot';

    public function handle(AutoMissService $autoMiss): int
    {
        $moved = 0;
        $missed = 0;

        User::query()->chunkById(100, function ($users) use ($autoMiss, &$moved, &$missed) {
            foreach ($users as $user) {
                $r = $autoMiss->sweep($user);
                $missed += $r['missed'];
                $moved += $r['moved'];
            }
        });

        $this->info("Auto-missed {$missed} item(s), moved {$moved} to a free slot.");

        return self::SUCCESS;
    }
}
