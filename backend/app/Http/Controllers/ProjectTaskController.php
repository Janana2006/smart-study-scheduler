<?php

namespace App\Http\Controllers;

use App\Http\Requests\ProjectTaskRequest;
use App\Http\Requests\RescheduleProjectTaskRequest;
use App\Http\Resources\ProjectResource;
use App\Http\Resources\ProjectTaskResource;
use App\Models\Project;
use App\Models\ProjectProgressLog;
use App\Models\ProjectTask;
use App\Services\ProjectTaskService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

class ProjectTaskController extends Controller
{
    public function __construct(private ProjectTaskService $service)
    {
    }

    public function index(Project $project)
    {
        Gate::authorize('view', $project);

        return ProjectTaskResource::collection(
            $project->tasks()->orderBy('display_order')->orderBy('id')->get()
        );
    }

    public function store(ProjectTaskRequest $request, Project $project): JsonResponse
    {
        Gate::authorize('update', $project);

        $data = $request->validated();
        $this->service->assertDueDate($project, $data['due_date'] ?? null);
        $data['display_order'] ??= ((int) ProjectTask::where('project_id', $project->id)->max('display_order')) + 1;

        $task = $project->tasks()->create($data);
        ProjectProgressLog::record($project, 'task_created', $task, null, null, $task->status);

        return (new ProjectTaskResource($task->refresh()))->response()->setStatusCode(201);
    }

    public function show(ProjectTask $task): ProjectTaskResource
    {
        Gate::authorize('view', $task);

        return new ProjectTaskResource($task);
    }

    public function update(ProjectTaskRequest $request, ProjectTask $task): ProjectTaskResource
    {
        Gate::authorize('update', $task);

        $data = $request->validated();
        $this->service->assertDueDate($task->project, $data['due_date'] ?? null);

        $old = $task->status;
        $task->fill($data);
        $task->syncStatus(); // estimated_minutes may have changed
        $task->save();

        ProjectProgressLog::record($task->project, 'task_updated', $task, null, $old, $task->status);

        return new ProjectTaskResource($task);
    }

    public function destroy(ProjectTask $task): Response
    {
        Gate::authorize('delete', $task);

        ProjectProgressLog::record($task->project, 'task_deleted', null, null, $task->status, null, ['title' => $task->title]);
        $task->delete();

        return response()->noContent();
    }

    public function complete(ProjectTask $task): JsonResponse
    {
        Gate::authorize('update', $task);

        return $this->respond($this->service->complete($task), 'Task completed.');
    }

    public function uncomplete(ProjectTask $task): JsonResponse
    {
        Gate::authorize('update', $task);

        return $this->respond($this->service->uncomplete($task), 'Task marked as not completed.');
    }

    public function miss(ProjectTask $task): JsonResponse
    {
        Gate::authorize('update', $task);

        return $this->respond($this->service->miss($task), 'Task marked as missed.');
    }

    public function reschedule(RescheduleProjectTaskRequest $request, ProjectTask $task): JsonResponse
    {
        Gate::authorize('update', $task);

        return $this->respond(
            $this->service->reschedule($task, $request->validated('due_date')),
            'Task rescheduled.'
        );
    }

    private function respond(ProjectTask $task, string $message): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'task' => new ProjectTaskResource($task),
            'project' => ProjectResource::fresh($task->project),
        ]);
    }
}
