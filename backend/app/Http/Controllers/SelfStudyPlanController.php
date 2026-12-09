<?php

namespace App\Http\Controllers;

use App\Services\SelfStudyPlanService;
use App\Services\SelfStudyProgressService;
use App\Services\SelfStudyService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Self-study plans (a goal with an end date, hours per day and lessons) and their lessons.
 * Users only ever reach their own plans: another user's id is a 404.
 */
class SelfStudyPlanController extends Controller
{
    public function __construct(private SelfStudyPlanService $plans, private SelfStudyService $selfStudy, private SelfStudyProgressService $progress)
    {
    }

    /** GET /api/self-study/plans */
    public function index(Request $request): JsonResponse
    {
        return response()->json(['plans' => $this->plans->list($request->user())]);
    }

    /** POST /api/self-study/plans */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'category' => ['nullable', Rule::in(SelfStudyService::CATEGORIES)],
            'priority' => ['sometimes', Rule::in(['Low', 'Medium', 'High'])],
            'start_date' => ['nullable', 'date_format:Y-m-d'],
            'end_date' => ['required', 'date_format:Y-m-d'],
            'daily_hours' => ['required', 'numeric', 'min:0.5', 'max:12'],
        ]);

        return response()->json($this->plans->create($request->user(), $data), 201);
    }

    /** GET /api/self-study/plans/{plan} - the plan, its lessons and its sessions */
    public function show(Request $request, int $plan): JsonResponse
    {
        $model = $this->plans->find($request->user(), $plan);

        return response()->json([
            'plan' => $this->plans->present($model),
            'sessions' => $this->selfStudy->list($request->user(), ['plan_id' => $model->id, 'sort' => 'date'])['tasks'],
            'history' => $this->progress->forPlan($model)['history'],
        ]);
    }

    /** GET /api/self-study/plans/{plan}/progress */
    public function progress(Request $request, int $plan): JsonResponse
    {
        return response()->json($this->progress->forPlan($this->plans->find($request->user(), $plan)));
    }

    /** PUT /api/self-study/plans/{plan} */
    public function update(Request $request, int $plan): JsonResponse
    {
        $model = $this->plans->find($request->user(), $plan);
        $data = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'category' => ['sometimes', Rule::in(SelfStudyService::CATEGORIES)],
            'priority' => ['sometimes', Rule::in(['Low', 'Medium', 'High'])],
            'start_date' => ['sometimes', 'date_format:Y-m-d'],
            'end_date' => ['sometimes', 'date_format:Y-m-d'],
            'daily_hours' => ['sometimes', 'numeric', 'min:0.5', 'max:12'],
            'status' => ['sometimes', Rule::in(['Active', 'Archived'])],
        ]);

        return response()->json($this->plans->update($request->user(), $model, $data));
    }

    /** DELETE /api/self-study/plans/{plan} */
    public function destroy(Request $request, int $plan): JsonResponse
    {
        $this->plans->delete($this->plans->find($request->user(), $plan));

        return response()->json(['message' => 'Study plan deleted.']);
    }

    /** POST /api/self-study/plans/{plan}/generate */
    public function generate(Request $request, int $plan): JsonResponse
    {
        return response()->json($this->plans->regenerate($this->plans->find($request->user(), $plan)));
    }

    /** POST /api/self-study/plans/{plan}/lessons */
    public function storeLesson(Request $request, int $plan): JsonResponse
    {
        $model = $this->plans->find($request->user(), $plan);
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'estimated_minutes' => ['required', 'integer', 'min:5', 'max:6000'],
            'priority' => ['sometimes', Rule::in(['Low', 'Medium', 'High'])],
        ]);

        return response()->json($this->plans->addLesson($model, $data), 201);
    }

    /** PUT /api/self-study/plans/{plan}/lessons/{lesson} */
    public function updateLesson(Request $request, int $plan, int $lesson): JsonResponse
    {
        $model = $this->plans->find($request->user(), $plan);
        $data = $request->validate([
            'title' => ['sometimes', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'estimated_minutes' => ['sometimes', 'integer', 'min:5', 'max:6000'],
            'priority' => ['sometimes', Rule::in(['Low', 'Medium', 'High'])],
        ]);

        return response()->json($this->plans->updateLesson($model, $this->plans->findLesson($model, $lesson), $data));
    }

    /** DELETE /api/self-study/plans/{plan}/lessons/{lesson} */
    public function destroyLesson(Request $request, int $plan, int $lesson): JsonResponse
    {
        $model = $this->plans->find($request->user(), $plan);

        return response()->json($this->plans->deleteLesson($model, $this->plans->findLesson($model, $lesson)));
    }
}
