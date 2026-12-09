<?php

namespace App\Http\Controllers;

use App\Http\Requests\LessonRequest;
use App\Http\Resources\ExamResource;
use App\Http\Resources\LessonResource;
use App\Models\Exam;
use App\Models\Lesson;
use App\Models\ProgressLog;
use App\Services\TimetableGeneratorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class LessonController extends Controller
{
    public function index(Exam $exam)
    {
        Gate::authorize('view', $exam);

        return LessonResource::collection(
            $exam->lessons()->orderBy('display_order')->orderBy('id')->get()
        );
    }

    public function store(LessonRequest $request, Exam $exam): JsonResponse
    {
        Gate::authorize('update', $exam);

        $data = $request->validated();
        $data['display_order'] ??= ((int) Lesson::where('exam_id', $exam->id)->max('display_order')) + 1;

        $lesson = $exam->lessons()->create($data);
        ProgressLog::record($exam, 'lesson_created', $lesson, null, null, $lesson->status);

        return (new LessonResource($lesson->refresh()))->response()->setStatusCode(201);
    }

    public function show(Lesson $lesson): LessonResource
    {
        Gate::authorize('view', $lesson);

        return new LessonResource($lesson);
    }

    public function update(LessonRequest $request, Lesson $lesson): LessonResource
    {
        Gate::authorize('update', $lesson);

        $old = $lesson->status;
        $lesson->fill($request->validated());
        $lesson->syncStatus(); // estimated_minutes may have changed
        $lesson->save();

        ProgressLog::record($lesson->exam, 'lesson_updated', $lesson, null, $old, $lesson->status);

        return new LessonResource($lesson);
    }

    public function destroy(Lesson $lesson): Response
    {
        Gate::authorize('delete', $lesson);

        ProgressLog::record($lesson->exam, 'lesson_deleted', null, null, $lesson->status, null, ['title' => $lesson->title]);
        $lesson->delete();

        return response()->noContent();
    }

    public function complete(Lesson $lesson, TimetableGeneratorService $generator): JsonResponse
    {
        Gate::authorize('update', $lesson);

        DB::transaction(function () use ($lesson, $generator) {
            $old = $lesson->status;

            $lesson->completed_minutes = $lesson->estimated_minutes;
            $lesson->syncStatus();
            $lesson->completed_at = now();
            $lesson->save();

            // the work is done, so cancel its remaining planned study sessions
            $lesson->studySessions()
                ->whereIn('type', ['Study', 'Past Paper'])
                ->where('status', 'Pending')
                ->update(['status' => 'Skipped']);

            ProgressLog::record($lesson->exam, 'lesson_completed', $lesson, null, $old, 'Completed');
            $generator->generateRevisions($lesson);
        });

        return response()->json([
            'lesson' => new LessonResource($lesson->refresh()),
            'exam' => ExamResource::fresh($lesson->exam),
        ]);
    }
}
