<?php

namespace App\Http\Controllers;

use App\Http\Requests\CalendarEventRequest;
use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\Project;
use App\Services\AutoMissService;
use App\Services\CalendarEventService;
use App\Services\CalendarService;
use App\Services\ConflictResolutionService;
use App\Services\DailyWorkloadService;
use App\Services\FreeSlotFinderService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

class CalendarController extends Controller
{
    private const MAX_RANGE_DAYS = 92;

    public function __construct(
        private CalendarService $calendar,
        private CalendarEventService $events,
        private ConflictResolutionService $resolver,
        private DailyWorkloadService $workload,
        private FreeSlotFinderService $finder,
        private AutoMissService $autoMiss,
    ) {
    }

    /** GET /api/calendar */
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'start' => ['nullable', 'date_format:Y-m-d'],
            'end' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start'],
            'exam_id' => ['nullable', 'integer'],
            'project_id' => ['nullable', 'integer'],
        ]);
        [$start, $end] = $this->range($request);
        $this->autoMiss->sweep($request->user());

        return response()->json($this->calendar->build($request->user(), $start, $end, $request->query()));
    }

    /** GET /api/calendar/upcoming */
    public function upcoming(Request $request): JsonResponse
    {
        $request->validate(['limit' => ['nullable', 'integer', 'min:1', 'max:100'], 'days' => ['nullable', 'integer', 'min:1', 'max:90']]);

        return response()->json([
            'events' => $this->calendar->upcoming($request->user(), (int) $request->query('limit', 20), (int) $request->query('days', 14)),
        ]);
    }

    /** GET /api/calendar/free-slots */
    public function freeSlots(Request $request): JsonResponse
    {
        $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'start' => ['nullable', 'date_format:Y-m-d'],
            'end' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start'],
            'minutes' => ['nullable', 'integer', 'min:5', 'max:720'],
        ]);

        $user = $request->user();
        $today = $this->finder->nowLocal($user)->toDateString();
        $start = $request->query('date', $request->query('start', $today));
        $end = $request->query('date', $request->query('end', Carbon::parse($start)->addDays(6)->toDateString()));
        $this->assertRange($start, $end);

        return response()->json([
            'minutes' => (int) $request->query('minutes', 30),
            'free_slots' => $this->finder->windowsForRange($user, $start, $end, (int) $request->query('minutes', 30)),
        ]);
    }

    /** GET /api/calendar/daily-workload */
    public function dailyWorkload(Request $request): JsonResponse
    {
        $request->validate(['start' => ['nullable', 'date_format:Y-m-d'], 'end' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:start'], 'date' => ['nullable', 'date_format:Y-m-d']]);

        $user = $request->user();
        $today = $this->finder->nowLocal($user)->toDateString();
        $start = $request->query('date', $request->query('start', $today));
        $end = $request->query('date', $request->query('end', $start));
        $this->assertRange($start, $end);

        return response()->json(['days' => $this->workload->forRange($user, $start, $end)]);
    }

    /** POST /api/calendar/events */
    public function store(CalendarEventRequest $request): JsonResponse
    {
        $result = $this->events->create($request->user(), $request->validated());

        if (! empty($result['dry_run']) || ! empty($result['cancelled'])) {
            return response()->json($result);
        }

        return response()->json($result + ['message' => $this->message($result)], 201);
    }

    /** PUT /api/calendar/events/{event} */
    public function update(CalendarEventRequest $request, CalendarEvent $event): JsonResponse
    {
        Gate::authorize('update', $event);

        $result = $this->events->update($event, $request->validated());

        return response()->json($result + ['message' => $this->message($result, 'Event updated.')]);
    }

    /** DELETE /api/calendar/events/{event} */
    public function destroy(CalendarEvent $event): Response
    {
        Gate::authorize('delete', $event);
        $event->delete();

        return response()->noContent();
    }

    /** POST /api/calendar/events/{event}/resolve-conflicts */
    public function resolveConflicts(Request $request, CalendarEvent $event): JsonResponse
    {
        Gate::authorize('update', $event);
        $data = $request->validate(['strategy' => ['required', 'in:move,keep']]);

        if ($data['strategy'] === 'keep') {
            return response()->json([
                'summary' => null,
                'conflicts' => $this->resolver->conflictsFor($event->user, $event->start_at, $event->end_at, ['ignore_event_id' => $event->id]),
                'message' => 'The conflict was kept. You can decide later.',
            ]);
        }

        $summary = $this->resolver->resolveForEvent($event);

        return response()->json(['summary' => $summary, 'message' => $summary['message'] ?? $summary['notice'] ?? 'Nothing needed to be moved.']);
    }

    public function lock(CalendarEvent $event): JsonResponse
    {
        Gate::authorize('update', $event);
        $event->update(['is_locked' => true]);

        return response()->json(['event' => $this->calendar->fromEvent($event->refresh()), 'message' => 'Event locked.']);
    }

    public function unlock(CalendarEvent $event): JsonResponse
    {
        Gate::authorize('update', $event);
        $event->update(['is_locked' => false]);

        return response()->json(['event' => $this->calendar->fromEvent($event->refresh()), 'message' => 'Event unlocked.']);
    }

    /** POST /api/calendar/rebalance */
    public function rebalance(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'include_missed' => ['sometimes', 'boolean'],
        ]);

        $summary = $this->resolver->rebalance($request->user(), $data['from'] ?? null, $data['to'] ?? null, (bool) ($data['include_missed'] ?? true));

        return response()->json([
            'summary' => $summary,
            'message' => $summary['message'] ?? $summary['notice'] ?? 'Your timetable is already balanced.',
        ]);
    }

    // ------------------------------------------------------------------ helpers

    private function message(array $result, string $default = 'Event saved.'): string
    {
        $summary = $result['summary'] ?? null;
        if ($summary && ($summary['moved_count'] ?? 0) > 0) {
            return $summary['message'];
        }
        if (! empty($result['auto_scheduled'])) {
            return 'Scheduled in the next free slot.';
        }

        return $default;
    }

    /** @return array{0:string,1:string} */
    private function range(Request $request): array
    {
        $now = $this->finder->nowLocal($request->user());
        $start = $request->query('start', $now->copy()->startOfWeek()->toDateString());
        $end = $request->query('end', Carbon::parse($start)->addDays(6)->toDateString());
        $this->assertRange($start, $end);

        return [$start, $end];
    }

    private function assertRange(string $start, string $end): void
    {
        if (Carbon::parse($start)->diffInDays(Carbon::parse($end)) > self::MAX_RANGE_DAYS) {
            abort(422, 'Choose a date range of at most '.self::MAX_RANGE_DAYS.' days.');
        }
    }
}
