<?php

namespace App\Http\Controllers;

use App\Http\Requests\RescheduleSessionRequest;
use App\Models\CalendarEvent;
use App\Services\AutoMissService;
use App\Services\FreeSlotFinderService;
use App\Services\TimetableService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Daily Timetable API. It reads and changes the same study sessions, project sessions and calendar events
 * as the Calendar API; there is no separate timetable data. {entry} is the calendar item id: study-12, project-5, event-9.
 */
class TimetableController extends Controller
{
    public function __construct(private TimetableService $timetable, private FreeSlotFinderService $finder, private AutoMissService $autoMiss)
    {
    }

    /** GET /api/timetable/day?date=YYYY-MM-DD */
    public function day(Request $request): JsonResponse
    {
        $request->validate(['date' => ['nullable', 'date_format:Y-m-d']]);
        $user = $request->user();
        $date = $request->query('date', $this->finder->nowLocal($user)->toDateString());

        $sweep = $this->autoMiss->sweep($user); // overdue work is marked missed and moved before the day is shown

        return response()->json($this->timetable->day($user, $date) + ['auto_missed' => $sweep]);
    }

    /** POST /api/schedule/auto-miss - the browser calls this every minute; it is safe to call at any time. */
    public function autoMissSweep(Request $request): JsonResponse
    {
        return response()->json($this->autoMiss->sweep($request->user()));
    }

    /** POST /api/timetable/manual */
    public function manual(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['nullable', 'required_with:end_time', 'date_format:H:i'],
            'end_time' => ['nullable', 'required_with:start_time', 'regex:/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/'],
            'estimated_minutes' => ['nullable', 'integer', 'min:5', 'max:720', 'required_without:start_time'],
            'event_type' => ['sometimes', Rule::in(CalendarEvent::WORK_TYPES)],
            'priority' => ['sometimes', Rule::in(['Low', 'Medium', 'High'])],
            'notes' => ['nullable', 'string', 'max:2000'],
            'due_date' => ['nullable', 'date_format:Y-m-d'],
            'source_type' => ['nullable', Rule::in(['exam', 'project', 'manual'])],
            'source_id' => ['nullable', 'integer'],
            'lesson_id' => ['nullable', 'integer'],
            'project_task_id' => ['nullable', 'integer'],
            'confirm_overload' => ['sometimes', 'boolean'],
        ]);

        if (! empty($data['start_time']) && ! empty($data['end_time'])
            && \App\Support\TimeUtil::toMinutes($data['end_time']) <= \App\Support\TimeUtil::toMinutes($data['start_time'])) {
            return response()->json(['message' => 'The end time must be after the start time.', 'errors' => ['end_time' => ['The end time must be after the start time.']]], 422);
        }

        $result = $this->timetable->createManual($request->user(), $data);

        return response()->json($result, 201);
    }

    /** PUT /api/timetable/{entry} */
    public function update(Request $request, string $entry): JsonResponse
    {
        [$kind, $model] = $this->timetable->resolve($entry);
        Gate::authorize('update', $model);

        $data = $request->validate([
            'title' => ['sometimes', 'string', 'max:255'],
            'date' => ['sometimes', 'date_format:Y-m-d'],
            'start_time' => ['sometimes', 'date_format:H:i'],
            'end_time' => ['sometimes', 'regex:/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/'],
            'priority' => ['sometimes', Rule::in(['Low', 'Medium', 'High'])],
            'notes' => ['nullable', 'string', 'max:2000'],
            'due_date' => ['nullable', 'date_format:Y-m-d'],
            'is_locked' => ['sometimes', 'boolean'],
            'confirm_overload' => ['sometimes', 'boolean'],
            'confirm_locked' => ['sometimes', 'boolean'],
            'confirmed' => ['sometimes', 'boolean'],
        ]);

        return response()->json($this->timetable->update($request->user(), $kind, $model, $data));
    }

    /** POST /api/timetable/{entry}/complete */
    public function complete(Request $request, string $entry): JsonResponse
    {
        [$kind, $model] = $this->timetable->resolve($entry);
        Gate::authorize('update', $model);

        return response()->json($this->timetable->complete($request->user(), $kind, $model));
    }

    /** POST /api/timetable/{entry}/uncomplete */
    public function uncomplete(Request $request, string $entry): JsonResponse
    {
        [$kind, $model] = $this->timetable->resolve($entry);
        Gate::authorize('update', $model);

        return response()->json($this->timetable->uncomplete($request->user(), $kind, $model));
    }

    /** POST /api/timetable/{entry}/miss */
    public function miss(Request $request, string $entry): JsonResponse
    {
        [$kind, $model] = $this->timetable->resolve($entry);
        Gate::authorize('update', $model);

        return response()->json($this->timetable->miss($request->user(), $kind, $model, $request->boolean('redistribute')));
    }

    /** POST /api/timetable/{entry}/reschedule */
    public function reschedule(RescheduleSessionRequest $request, string $entry): JsonResponse
    {
        [$kind, $model] = $this->timetable->resolve($entry);
        Gate::authorize('update', $model);

        return response()->json($this->timetable->reschedule($request->user(), $kind, $model, $request->validated()));
    }
}
