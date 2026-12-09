<?php

namespace App\Http\Controllers;

use App\Http\Requests\RescheduleSessionRequest;
use App\Models\CalendarEvent;
use App\Services\FreeSlotFinderService;
use App\Services\SelfStudyProgressService;
use App\Services\SelfStudyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Self Study API. A self-study task is one calendar_events row (event_type = self_study): the Timetable and the
 * Calendar show the same record. Users only ever reach their own tasks (another user's id is a 404).
 */
class SelfStudyController extends Controller
{
    private const TIME = '/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/';

    public function __construct(private SelfStudyService $selfStudy, private FreeSlotFinderService $finder, private SelfStudyProgressService $progress)
    {
    }

    /** GET /api/self-study?status=&priority=&period=week|month&sort=date|priority|status|duration|recent */
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'status' => ['nullable', Rule::in(['Pending', 'In Progress', 'Completed', 'Missed', 'Rescheduled'])],
            'priority' => ['nullable', Rule::in(['Low', 'Medium', 'High'])],
            'period' => ['nullable', Rule::in(['week', 'month'])],
            'sort' => ['nullable', Rule::in(['date', 'priority', 'status', 'duration', 'recent'])],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
            'plan_id' => ['nullable', 'integer'],
        ]);

        return response()->json($this->selfStudy->list($request->user(), array_filter($filters)));
    }

    /** GET /api/self-study/summary */
    public function summary(Request $request): JsonResponse
    {
        return response()->json($this->selfStudy->summary($request->user()));
    }

    /** GET /api/self-study/progress - overall progress, this week, last 7 days, streak, categories, plans */
    public function progress(Request $request): JsonResponse
    {
        return response()->json($this->progress->overall($request->user()));
    }

    /** GET /api/self-study/activity - the progress log: completed / uncompleted / missed, newest first */
    public function activity(Request $request): JsonResponse
    {
        $limit = max(1, min(100, (int) $request->query('limit', 20)));

        return response()->json(['activity' => $this->progress->activity($request->user(), $limit)]);
    }

    /** GET /api/self-study/upcoming */
    public function upcoming(Request $request): JsonResponse
    {
        $limit = max(1, min(20, (int) $request->query('limit', 5)));

        return response()->json(['tasks' => $this->selfStudy->upcoming($request->user(), $limit)]);
    }

    /** GET /api/self-study/free-slots?date=YYYY-MM-DD&minutes=60 */
    public function freeSlots(Request $request): JsonResponse
    {
        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d'], 'minutes' => ['nullable', 'integer', 'min:5', 'max:720']]);

        return response()->json(['date' => $data['date'], 'free_slots' => $this->selfStudy->freeSlots($request->user(), $data['date'], (int) ($data['minutes'] ?? 30))]);
    }

    /** GET /api/self-study/{id} */
    public function show(Request $request, int $id): JsonResponse
    {
        $event = $this->selfStudy->find($request->user(), $id);

        return response()->json(['task' => $this->selfStudy->present($event)]);
    }

    /** POST /api/self-study */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'description' => ['nullable', 'string', 'max:2000'],
            'category' => ['nullable', Rule::in(SelfStudyService::CATEGORIES)],
            'priority' => ['sometimes', Rule::in(['Low', 'Medium', 'High'])],
            'date' => ['required', 'date_format:Y-m-d'],
            'start_time' => ['nullable', 'date_format:H:i'],
            'end_time' => ['nullable', 'regex:'.self::TIME],
            'estimated_minutes' => ['required', 'integer', 'min:5', 'max:720'],
            'is_fixed' => ['sometimes', 'boolean'],
            'auto_schedule' => ['sometimes', 'boolean'],
            'exam_id' => ['nullable', 'integer'],
            'lesson_id' => ['nullable', 'integer'],
            'project_id' => ['nullable', 'integer'],
            'project_task_id' => ['nullable', 'integer'],
            'confirm_overload' => ['sometimes', 'boolean'],
        ]);
        $data['notes'] = $data['notes'] ?? $data['description'] ?? null;

        return response()->json($this->selfStudy->create($request->user(), $data), 201);
    }

    /** PUT /api/self-study/{id} */
    public function update(Request $request, int $id): JsonResponse
    {
        $event = $this->selfStudy->find($request->user(), $id);

        $data = $request->validate([
            'title' => ['sometimes', 'string', 'max:255'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'description' => ['nullable', 'string', 'max:2000'],
            'category' => ['sometimes', Rule::in(SelfStudyService::CATEGORIES)],
            'priority' => ['sometimes', Rule::in(['Low', 'Medium', 'High'])],
            'date' => ['sometimes', 'date_format:Y-m-d'],
            'start_time' => ['sometimes', 'date_format:H:i'],
            'end_time' => ['sometimes', 'regex:'.self::TIME],
            'estimated_minutes' => ['sometimes', 'integer', 'min:5', 'max:720'],
            'is_fixed' => ['sometimes', 'boolean'],
            'is_locked' => ['sometimes', 'boolean'],
            'exam_id' => ['nullable', 'integer'],
            'lesson_id' => ['nullable', 'integer'],
            'project_id' => ['nullable', 'integer'],
            'project_task_id' => ['nullable', 'integer'],
            'confirm_overload' => ['sometimes', 'boolean'],
            'confirm_locked' => ['sometimes', 'boolean'],
            'confirmed' => ['sometimes', 'boolean'],
        ]);
        if (array_key_exists('description', $data) && ! array_key_exists('notes', $data)) {
            $data['notes'] = $data['description'];
        }

        return response()->json($this->selfStudy->update($request->user(), $event, $data));
    }

    /** DELETE /api/self-study/{id} */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->selfStudy->delete($request->user(), $this->selfStudy->find($request->user(), $id));

        return response()->json(['message' => 'Task deleted.']);
    }

    /** POST /api/self-study/{id}/complete */
    public function complete(Request $request, int $id): JsonResponse
    {
        return response()->json($this->selfStudy->complete($request->user(), $this->selfStudy->find($request->user(), $id)));
    }

    /** POST /api/self-study/{id}/uncomplete */
    public function uncomplete(Request $request, int $id): JsonResponse
    {
        return response()->json($this->selfStudy->uncomplete($request->user(), $this->selfStudy->find($request->user(), $id)));
    }

    /** POST /api/self-study/{id}/miss */
    public function miss(Request $request, int $id): JsonResponse
    {
        $event = $this->selfStudy->find($request->user(), $id);

        return response()->json($this->selfStudy->miss($request->user(), $event, $request->boolean('redistribute')));
    }

    /** POST /api/self-study/{id}/reschedule */
    public function reschedule(RescheduleSessionRequest $request, int $id): JsonResponse
    {
        $event = $this->selfStudy->find($request->user(), $id);

        return response()->json($this->selfStudy->reschedule($request->user(), $event, $request->validated()));
    }
}
