<?php

namespace App\Services;

use App\Models\CalendarEvent;
use App\Models\ProjectSession;
use App\Models\StudySession;
use App\Models\User;
use App\Support\TimeUtil;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * Work that was not ticked off in time is handled automatically.
 *
 * A study session, project session or manual task that is still Pending / In Progress
 * `scheduling.auto_miss_grace_minutes` (10) after its end time is marked missed and moved to the next free slot:
 * after "now", never in sleep time, never over a fixed event or other work, and inside the exam / project limits.
 * Locked or fixed work is marked missed but stays where it is. Lectures and other fixed events are never touched.
 *
 * The sweep is idempotent. It runs from the scheduler (sessions:auto-miss), from a light call the browser makes
 * every minute, and whenever the calendar, timetable or dashboard header is loaded.
 */
class AutoMissService
{
    public function __construct(private FreeSlotFinderService $finder, private TimetableService $timetable)
    {
    }

    /**
     * @return array{missed:int,moved:int,unplaced:int,items:array<int, array<string, mixed>>}
     */
    public function sweep(User $user): array
    {
        // Two requests at the same moment must not process the same session twice.
        $result = Cache::lock('auto-miss:'.$user->id, 30)->get(fn () => $this->run($user));

        return $result === false ? $this->empty() : $result;
    }

    /** @return array{missed:int,moved:int,unplaced:int,items:array<int, array<string, mixed>>} */
    private function run(User $user): array
    {
        $now = $this->finder->nowLocal($user);
        $cutoff = $now->copy()->subMinutes((int) config('scheduling.auto_miss_grace_minutes', 10))->format('Y-m-d H:i');
        $out = $this->empty();

        foreach ($this->overdue($user, $now, $cutoff) as [$kind, $model, $title, $startAt]) {
            try {
                [, $redistribution] = $this->timetable->missRecord($user, $kind, $model, true);
            } catch (\Throwable $e) {
                report($e); // one broken record must not stop the rest

                continue;
            }

            $moved = ($redistribution['status'] ?? null) === 'moved';
            $out['missed']++;
            $out[$moved ? 'moved' : 'unplaced']++;
            $out['items'][] = [
                'title' => $title,
                'status' => $moved ? 'moved' : 'missed',
                'from' => $startAt,
                'to' => $moved ? ($redistribution['to']['date'].' '.$redistribution['to']['start_time']) : null,
                'note' => $redistribution['note'] ?? null,
            ];
        }

        return $out;
    }

    /**
     * Pending / In Progress work whose end time plus the grace period has passed, oldest first.
     *
     * @return array<int, array{0:string,1:\Illuminate\Database\Eloquent\Model,2:string,3:string}> kind, record, title, start
     */
    private function overdue(User $user, Carbon $now, string $cutoff): array
    {
        $open = ['Pending', 'In Progress'];
        $today = $now->toDateString();
        $from = $now->copy()->subDays((int) config('scheduling.auto_miss_lookback_days', 30))->toDateString();
        $due = [];

        StudySession::with(['exam', 'lesson'])
            ->whereHas('exam', fn ($q) => $q->where('user_id', $user->id))
            ->whereIn('status', $open)
            ->whereDate('scheduled_date', '>=', $from)->whereDate('scheduled_date', '<=', $today)
            ->get()
            ->each(function (StudySession $s) use (&$due, $cutoff) {
                if ($this->endedBy($s->scheduled_date, $s->start_time, $s->end_time, $cutoff)) {
                    $due[] = ['study', $s, $s->title, $s->scheduled_date->toDateString().' '.substr((string) $s->start_time, 0, 5)];
                }
            });

        ProjectSession::with(['project', 'task'])
            ->whereHas('project', fn ($q) => $q->where('user_id', $user->id))
            ->whereIn('status', $open)
            ->whereDate('scheduled_date', '>=', $from)->whereDate('scheduled_date', '<=', $today)
            ->get()
            ->each(function (ProjectSession $s) use (&$due, $cutoff) {
                if ($this->endedBy($s->scheduled_date, $s->start_time, $s->end_time, $cutoff)) {
                    $due[] = ['project', $s, $s->title, $s->scheduled_date->toDateString().' '.substr((string) $s->start_time, 0, 5)];
                }
            });

        // manual tasks (work events); lectures, appointments and other fixed event types are never auto-missed
        CalendarEvent::where('user_id', $user->id)
            ->whereIn('status', $open)
            ->whereIn('event_type', CalendarEvent::WORK_TYPES)
            ->where('start_at', '>=', Carbon::parse($from.' 00:00'))
            ->where('end_at', '<=', Carbon::parse($cutoff))
            ->get()
            ->each(function (CalendarEvent $e) use (&$due) {
                $due[] = ['event', $e, $e->title, $e->start_at->format('Y-m-d H:i')];
            });

        usort($due, fn ($a, $b) => $a[3] <=> $b[3]);

        return $due;
    }

    private function endedBy(Carbon $date, string $start, string $end, string $cutoff): bool
    {
        $startMin = TimeUtil::toMinutes($start);
        $endAt = Carbon::parse($date->toDateString())->addMinutes(TimeUtil::endMinutes($end, $startMin))->format('Y-m-d H:i');

        return $endAt <= $cutoff;
    }

    private function empty(): array
    {
        return ['missed' => 0, 'moved' => 0, 'unplaced' => 0, 'items' => []];
    }
}
