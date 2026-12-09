<?php

namespace App\Http\Controllers;

use App\Services\AutoMissService;
use App\Services\CalendarService;
use App\Services\DailyWorkloadService;
use App\Services\DashboardService;
use App\Services\FreeSlotFinderService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function __construct(
        private CalendarService $calendar,
        private DailyWorkloadService $workload,
        private FreeSlotFinderService $finder,
        private AutoMissService $autoMiss,
        private DashboardService $dashboard,
    ) {
    }

    /** GET /api/dashboard - the whole read-only Dashboard in one response. */
    public function show(Request $request): JsonResponse
    {
        $this->autoMiss->sweep($request->user()); // overdue work is missed and moved first, so the numbers are current

        return response()->json($this->dashboard->build($request->user()));
    }

    /** GET /api/dashboard/today - the day's summary, timetable and focus items */
    public function today(Request $request): JsonResponse
    {
        $this->autoMiss->sweep($request->user());

        return response()->json($this->dashboard->todayData($request->user()));
    }

    /** GET /api/dashboard/progress - the one overall progress figure */
    public function progress(Request $request): JsonResponse
    {
        return response()->json(['overall_progress' => $this->dashboard->overall($request->user())]);
    }

    /** GET /api/dashboard/deadlines */
    public function deadlines(Request $request): JsonResponse
    {
        return response()->json(['upcoming_deadlines' => $this->dashboard->deadlines($request->user())]);
    }

    /** GET /api/dashboard/missed */
    public function missed(Request $request): JsonResponse
    {
        return response()->json(['missed_items' => $this->dashboard->missed($request->user())]);
    }

    /** GET /api/dashboard/now - what the live time header needs. */
    public function now(Request $request): JsonResponse
    {
        $user = $request->user();
        $this->autoMiss->sweep($user);
        $settings = $user->schedulingSettings();
        $now = $this->finder->nowLocal($user);
        $nowStr = $now->format('Y-m-d H:i');
        $minute = $now->hour * 60 + $now->minute;
        $date = $now->toDateString();

        $active = fn ($i) => ! $i['all_day'] && ! in_array($i['status'], ['Rescheduled', 'Missed', 'Skipped', 'Cancelled'], true);
        $today = array_values(array_filter($this->calendar->items($user, $date, $date), $active));
        $upcoming = array_values(array_filter(
            $this->calendar->items($user, $date, $now->copy()->addDays(7)->toDateString()),
            fn ($i) => $active($i) && $i['status'] !== 'Completed' && $i['start_at'] > $nowStr
        ));
        usort($upcoming, fn ($a, $b) => $a['start_at'] <=> $b['start_at']);

        $current = array_values(array_filter($today, fn ($i) => $i['start_at'] <= $nowStr && $i['end_at'] > $nowStr && $i['status'] !== 'Completed'));
        usort($current, fn ($a, $b) => [! $a['is_fixed'], $a['start_at']] <=> [! $b['is_fixed'], $b['start_at']]); // fixed events win
        $current = $current[0] ?? null;

        $next = $upcoming[0] ?? null;
        if ($next) {
            $next['seconds_until_start'] = max(0, Carbon::parse($next['start_at'])->diffInSeconds(Carbon::parse($nowStr), true));
        }

        return response()->json([
            'server_time' => $now->toIso8601String(),
            'timezone' => $settings['timezone'],
            'clock_format' => $settings['clock_format'],
            'is_sleep_time' => $this->finder->isInSleep($user, $minute, $minute + 1),
            'sleep' => ['start' => $settings['sleep_start'], 'end' => $settings['sleep_end']],
            'current_event' => $current,
            'next_event' => $next,
            'today_workload' => $this->workload->forDay($user, $date),
            // compact list so the browser can keep the status/countdown accurate between refreshes
            'today_items' => array_map(fn ($i) => [
                'id' => $i['id'], 'title' => $i['title'], 'event_type' => $i['event_type'], 'category' => $i['category'],
                'is_fixed' => $i['is_fixed'], 'status' => $i['status'], 'start_at' => $i['start_at'], 'end_at' => $i['end_at'],
                'is_work' => $i['is_work'],
            ], $today),
        ]);
    }
}
