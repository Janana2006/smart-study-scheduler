<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreExamRequest;
use App\Http\Requests\UpdateExamRequest;
use App\Http\Resources\ExamResource;
use App\Models\Exam;
use App\Services\ProgressCalculationService;
use App\Services\TimetableGeneratorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

class ExamController extends Controller
{
    public function index(Request $request)
    {
        $exams = $request->user()->exams()
            ->with(['lessons', 'studySessions.lesson'])
            ->orderBy('exam_date')
            ->get();

        return ExamResource::collection($exams);
    }

    public function store(StoreExamRequest $request): JsonResponse
    {
        $exam = $request->user()->exams()->create($request->validated());

        return ExamResource::fresh($exam)->response()->setStatusCode(201);
    }

    public function show(Exam $exam): ExamResource
    {
        Gate::authorize('view', $exam);

        return ExamResource::fresh($exam);
    }

    public function update(UpdateExamRequest $request, Exam $exam): ExamResource
    {
        Gate::authorize('update', $exam);
        $exam->update($request->validated());

        return ExamResource::fresh($exam);
    }

    public function destroy(Exam $exam): Response
    {
        Gate::authorize('delete', $exam);
        $exam->delete();

        return response()->noContent();
    }

    public function generatePlan(Exam $exam, TimetableGeneratorService $generator): JsonResponse
    {
        Gate::authorize('update', $exam);
        $plan = $generator->generate($exam);

        return response()->json([
            'plan' => $plan,
            'exam' => ExamResource::fresh($exam),
        ]);
    }

    public function progress(Exam $exam, ProgressCalculationService $progress): JsonResponse
    {
        Gate::authorize('view', $exam);

        return response()->json($progress->calculate($exam->fresh(['lessons', 'studySessions'])));
    }
}
