<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\ProjectSession;
use App\Models\StudySession;
use App\Models\User;
use App\Support\TimeUtil;
use Carbon\Carbon;

/**
 * Finds free working time for a user.
 *
 * Everything that occupies time is taken into account: the sleep window, fixed events (lectures,
 * appointments, job shifts, meetings, unavailable time, exams), existing exam / project sessions
 * (pending, in progress and completed), manual work events and locked sessions. A slot is never
 * returned inside the sleep window, never overlaps anything, always keeps a break around other items
 * and never pushes a day over the user's daily work capacity.
 */
class FreeSlotFinderService
{
    public const STATUSES_OCCUPYING_TIME = ['Pending', 'In Progress', 'Completed'];

    // ------------------------------------------------------------------ sleep / awake time

    /** @return array<int, array{0:int,1:int}> sleep intervals as minutes of the day, e.g. [[0, 240]]. */
    public function sleepIntervals(User $user): array
    {
        $s = $user->schedulingSettings();
        $start = TimeUtil::toMinutes($s['sleep_start']);
        $end = TimeUtil::toMinutes($s['sleep_end']);

        if ($start === $end) {
            return [];
        }
        if ($start < $end) {
            return [[$start, $end]];
        }

        // overnight window, e.g. 23:00 -> 06:00
        return array_values(array_filter([[0, $end], [$start, 1440]], fn ($i) => $i[1] > $i[0]));
    }

    /** Minutes of the day outside the sleep window (1200 for the default 00:00-04:00 sleep). */
    public function awakeMinutes(User $user): int
    {
        return 1440 - TimeUtil::unionMinutes($this->sleepIntervals($user));
    }

    public function isInSleep(User $user, int $start, int $end): bool
    {
        foreach ($this->sleepIntervals($user) as [$s, $e]) {
            if ($start < $e && $end > $s) {
                return true;
            }
        }

        return false;
    }

    public function nowLocal(User $user): Carbon
    {
        return Carbon::now($user->schedulingSettings()['timezone']);
    }

    /**
     * Earliest minute of the day at which a generated session may start on $date, in the user's own timezone:
     * null for a day that is already over, 0 for a future day, and "now" (rounded up to 5 minutes) for today,
     * so a plan is never put in the past.
     */
    public function earliestForGeneration(User $user, string $date): ?int
    {
        $now = $this->nowLocal($user);
        $today = $now->toDateString();

        if ($date < $today) {
            return null;
        }
        if ($date > $today) {
            return 0;
        }

        return (int) (ceil(($now->hour * 60 + $now->minute + ($now->second > 0 ? 1 : 0)) / 5) * 5);
    }

    // ------------------------------------------------------------------ occupied time

    /**
     * Everything that occupies time on a date (sleep excluded).
     *
     * @param  array{study?:int[],project?:int[],event?:int[]}  $exclude  ids to ignore (items being moved)
     * @return array<int, array<string, mixed>>
     */
    public function busyItems(User $user, string $date, array $exclude = []): array
    {
        $items = [];
        $dayStart = Carbon::parse($date)->startOfDay();
        $dayEnd = $dayStart->copy()->addDay();

        $events = CalendarEvent::where('user_id', $user->id)
            ->whereNotIn('status', CalendarEvent::FREE_STATUSES)
            ->where('start_at', '<', $dayEnd)
            ->where('end_at', '>', $dayStart)
            ->when(! empty($exclude['event']), fn ($q) => $q->whereNotIn('id', $exclude['event']))
            ->get();

        foreach ($events as $e) {
            $start = $e->start_at->lt($dayStart) ? 0 : $e->start_at->hour * 60 + $e->start_at->minute;
            $end = $e->end_at->gte($dayEnd) ? 1440 : $e->end_at->hour * 60 + $e->end_at->minute;
            $work = $e->isWork();
            $items[] = [
                'start' => $start, 'end' => $end, 'source' => 'event', 'id' => $e->id,
                'fixed' => ! $work || $e->is_fixed, 'locked' => $e->is_locked || (! $work) || $e->is_fixed,
                'work' => $work, 'title' => $e->title, 'type' => $e->event_type, 'status' => $e->status,
            ];
        }

        $study = StudySession::whereHas('exam', fn ($q) => $q->where('user_id', $user->id))
            ->whereDate('scheduled_date', $date)
            ->whereIn('status', self::STATUSES_OCCUPYING_TIME)
            ->when(! empty($exclude['study']), fn ($q) => $q->whereNotIn('id', $exclude['study']))
            ->get();
        foreach ($study as $s) {
            $st = TimeUtil::toMinutes($s->start_time);
            $items[] = [
                'start' => $st, 'end' => TimeUtil::endMinutes($s->end_time, $st),
                'source' => 'study', 'id' => $s->id, 'fixed' => $s->is_fixed, 'locked' => $s->is_locked || $s->is_fixed,
                'work' => true, 'title' => $s->title, 'type' => $s->type, 'status' => $s->status,
            ];
        }

        $project = ProjectSession::whereHas('project', fn ($q) => $q->where('user_id', $user->id))
            ->whereDate('scheduled_date', $date)
            ->whereIn('status', self::STATUSES_OCCUPYING_TIME)
            ->when(! empty($exclude['project']), fn ($q) => $q->whereNotIn('id', $exclude['project']))
            ->get();
        foreach ($project as $s) {
            $st = TimeUtil::toMinutes($s->start_time);
            $items[] = [
                'start' => $st, 'end' => TimeUtil::endMinutes($s->end_time, $st),
                'source' => 'project', 'id' => $s->id, 'fixed' => $s->is_fixed, 'locked' => $s->is_locked || $s->is_fixed,
                'work' => true, 'title' => $s->title, 'type' => $s->type, 'status' => $s->status,
            ];
        }

        $exams = Exam::where('user_id', $user->id)->whereDate('exam_date', $date)->whereNotNull('exam_time')->get();
        foreach ($exams as $exam) {
            $start = TimeUtil::toMinutes($exam->exam_time);
            $items[] = [
                'start' => $start, 'end' => min(1440, $start + (int) config('scheduling.exam_duration_minutes')),
                'source' => 'exam', 'id' => $exam->id, 'fixed' => true, 'locked' => true,
                'work' => false, 'title' => $exam->name, 'type' => 'exam', 'status' => 'Pending',
            ];
        }

        return array_values(array_filter($items, fn ($i) => $i['end'] > $i['start']));
    }

    /** Break kept around an item. Fixed events (and long ones) get a larger buffer. */
    public function marginFor(array $item): int
    {
        if (! $item['fixed'] && $item['source'] !== 'exam') {
            return (int) config('scheduling.break_minutes');
        }

        return ($item['end'] - $item['start']) >= (int) config('scheduling.long_event_minutes')
            ? (int) config('scheduling.long_event_break_minutes')
            : (int) config('scheduling.fixed_event_break_minutes');
    }

    // ------------------------------------------------------------------ free windows and slots

    /**
     * Free windows (minutes of the day) where work may be placed, breaks included.
     *
     * @param  array{earliest?:int,latest?:int,exclude?:array}  $opts
     * @return array<int, array{0:int,1:int}>
     */
    public function freeWindows(User $user, string $date, array $opts = []): array
    {
        $earliest = $opts['earliest'] ?? 0;
        $latest = $opts['latest'] ?? 1440;

        $busy = $this->sleepIntervals($user);
        foreach ($this->busyItems($user, $date, $opts['exclude'] ?? []) as $item) {
            $m = $this->marginFor($item);
            $busy[] = [max(0, $item['start'] - $m), min(1440, $item['end'] + $m)];
        }

        return TimeUtil::subtract($earliest, $latest, $busy);
    }

    /**
     * First slot of $minutes on a date.
     *
     * @param  array{earliest?:int,latest?:int,preferred_start?:int|null,exclude?:array,enforce_capacity?:bool}  $opts
     * @return array{0:int,1:int}|null [start, end] in minutes of the day
     */
    public function findSlot(User $user, string $date, int $minutes, array $opts = []): ?array
    {
        if ($minutes <= 0) {
            return null;
        }

        if ($opts['enforce_capacity'] ?? true) {
            $day = app(DailyWorkloadService::class)->forDay($user, $date, $opts['exclude'] ?? []);
            if ($day['daily_planned_minutes'] + $minutes > $day['capacity_minutes']) {
                return null;
            }
        }

        $windows = $this->freeWindows($user, $date, $opts);
        $preferred = $opts['preferred_start'] ?? null;

        if ($preferred !== null) {
            foreach ($windows as [$s, $e]) {
                $s = max($s, $preferred);
                if ($e - $s >= $minutes) {
                    return [$s, $s + $minutes];
                }
            }
        }

        foreach ($windows as [$s, $e]) {
            if ($e - $s >= $minutes) {
                return [$s, $s + $minutes];
            }
        }

        return null;
    }

    /**
     * Next free slot starting at $from, searching forward day by day.
     *
     * Options: until (Y-m-d, inclusive), allowed (callable(string $date): bool), exclude, preferred_start
     * (used on days after the first), allow_earlier (finally try the free time before $from on its own day),
     * not_past (default true: never earlier than "now" in the user's timezone).
     *
     * @return array{date:string,start:int,end:int}|null
     */
    public function findNextSlot(User $user, int $minutes, Carbon $from, array $opts = []): ?array
    {
        $now = $this->nowLocal($user);
        $today = $now->toDateString();
        $nowMinutes = (int) (ceil(($now->hour * 60 + $now->minute + ($now->second > 0 ? 1 : 0)) / 5) * 5);
        $notPast = $opts['not_past'] ?? true;

        $firstDate = $from->toDateString();
        $until = $opts['until'] ?? Carbon::parse($firstDate)->addDays((int) config('scheduling.search_horizon_days'))->toDateString();
        $allowed = $opts['allowed'] ?? null;
        $base = ['exclude' => $opts['exclude'] ?? [], 'latest' => $opts['latest'] ?? 1440];

        $earliestFor = function (string $date, int $fromMinutes) use ($notPast, $today, $nowMinutes): int {
            $earliest = $fromMinutes;
            if ($notPast && $date === $today) {
                $earliest = max($earliest, $nowMinutes);
            }

            return $earliest;
        };

        for ($d = Carbon::parse($firstDate); $d->toDateString() <= $until; $d->addDay()) {
            $date = $d->toDateString();
            if ($notPast && $date < $today) {
                continue;
            }
            if ($allowed && ! $allowed($date)) {
                continue;
            }

            $isFirst = $date === $firstDate;
            $fromMinutes = $isFirst ? $from->hour * 60 + $from->minute : 0;
            $slot = $this->findSlot($user, $date, $minutes, $base + [
                'earliest' => $earliestFor($date, $fromMinutes),
                'preferred_start' => $isFirst ? null : ($opts['preferred_start'] ?? null),
            ]);

            if ($slot) {
                return ['date' => $date, 'start' => $slot[0], 'end' => $slot[1]];
            }
        }

        if (($opts['allow_earlier'] ?? false) && $from->hour * 60 + $from->minute > 0 && (! $allowed || $allowed($firstDate))
            && (! $notPast || $firstDate >= $today)) {
            $slot = $this->findSlot($user, $firstDate, $minutes, $base + [
                'earliest' => $earliestFor($firstDate, 0),
                'latest' => min($base['latest'], $from->hour * 60 + $from->minute + $minutes),
            ]);
            if ($slot) {
                return ['date' => $firstDate, 'start' => $slot[0], 'end' => $slot[1]];
            }
        }

        return null;
    }

    /**
     * Human friendly alternatives for a time that is not available.
     *
     * @return array<int, array{date:string,start_time:string,end_time:string,minutes:int,label:string}>
     */
    public function suggestions(User $user, int $minutes, string $date, int $requestedStart, array $opts = []): array
    {
        $until = $opts['until'] ?? null;
        $allowed = $opts['allowed'] ?? null;
        $exclude = $opts['exclude'] ?? [];
        $limit = $opts['limit'] ?? 6;
        $now = $this->nowLocal($user);
        $today = $now->toDateString();
        $nowMinutes = (int) (ceil(($now->hour * 60 + $now->minute) / 5) * 5);
        $out = [];

        $push = function (string $d, array $slot, string $label) use (&$out) {
            foreach ($out as $o) {
                if ($o['date'] === $d && $o['start_time'] === TimeUtil::fromMinutes($slot[0])) {
                    return;
                }
            }
            $out[] = [
                'date' => $d, 'start_time' => TimeUtil::fromMinutes($slot[0]), 'end_time' => TimeUtil::fromMinutes($slot[1]),
                'minutes' => $slot[1] - $slot[0], 'label' => $label,
            ];
        };

        $dayOk = fn (string $d) => $d >= $today && (! $until || $d <= $until) && (! $allowed || $allowed($d));
        $floor = fn (string $d) => $d === $today ? $nowMinutes : 0;

        if ($dayOk($date)) {
            $before = $this->findSlot($user, $date, $minutes, [
                'earliest' => $floor($date), 'latest' => max($floor($date), $requestedStart), 'exclude' => $exclude,
            ]);
            if ($before) {
                $push($date, $before, 'Same day before the busy time');
            }

            $after = $this->findSlot($user, $date, $minutes, [
                'earliest' => max($floor($date), $requestedStart), 'exclude' => $exclude,
            ]);
            if ($after) {
                $push($date, $after, 'Same day after the busy time');
            }
        }

        $next = $this->findNextSlot($user, $minutes, Carbon::parse($date)->addDay()->startOfDay(), [
            'until' => $until, 'allowed' => $allowed, 'exclude' => $exclude, 'preferred_start' => 480,
        ]);
        if ($next) {
            $push($next['date'], [$next['start'], $next['end']], 'Next available day');
        }

        if ($until) {
            $early = $this->findNextSlot($user, $minutes, $now->copy(), [
                'until' => $until, 'allowed' => $allowed, 'exclude' => $exclude, 'preferred_start' => 480,
            ]);
            if ($early) {
                $push($early['date'], [$early['start'], $early['end']], 'Earlier free slot before the due date');
            }
        }

        // a few more days so the picker always has choices
        $cursor = $next ? Carbon::parse($next['date'])->addDay()->startOfDay() : null;
        while ($cursor && count($out) < $limit) {
            $more = $this->findNextSlot($user, $minutes, $cursor, [
                'until' => $until, 'allowed' => $allowed, 'exclude' => $exclude, 'preferred_start' => 480,
            ]);
            if (! $more) {
                break;
            }
            $push($more['date'], [$more['start'], $more['end']], 'Next available day');
            $cursor = Carbon::parse($more['date'])->addDay()->startOfDay();
        }

        return array_slice($out, 0, $limit);
    }

    /**
     * Every free window of at least $minutes for each day in a range (for the free-slots endpoint).
     *
     * @return array<int, array<string, mixed>>
     */
    public function windowsForRange(User $user, string $from, string $to, int $minutes = 30, array $opts = []): array
    {
        $now = $this->nowLocal($user);
        $today = $now->toDateString();
        $nowMinutes = (int) (ceil(($now->hour * 60 + $now->minute) / 5) * 5);
        $out = [];

        for ($d = Carbon::parse($from); $d->toDateString() <= $to; $d->addDay()) {
            $date = $d->toDateString();
            if ($date < $today || (! empty($opts['allowed']) && ! $opts['allowed']($date))) {
                continue;
            }
            $day = app(DailyWorkloadService::class)->forDay($user, $date, $opts['exclude'] ?? []);
            foreach ($this->freeWindows($user, $date, ['earliest' => $date === $today ? $nowMinutes : 0, 'exclude' => $opts['exclude'] ?? []]) as [$s, $e]) {
                if ($e - $s >= $minutes) {
                    $out[] = [
                        'date' => $date,
                        'start_time' => TimeUtil::fromMinutes($s),
                        'end_time' => TimeUtil::fromMinutes($e),
                        'minutes' => $e - $s,
                        'daily_remaining_capacity' => $day['daily_remaining_capacity'],
                        'daily_status' => $day['daily_status'],
                    ];
                }
            }
        }

        return $out;
    }
}
