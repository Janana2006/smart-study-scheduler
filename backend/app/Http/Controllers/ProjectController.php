<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreProjectRequest;
use App\Http\Requests\UpdateProjectRequest;
use App\Http\Resources\ProjectResource;
use App\Models\Project;
use App\Services\ProjectProgressCalculationService;
use App\Services\ProjectTimetableGeneratorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;

class ProjectController extends Controller
{
    public function index(Request $request)
    {
        $projects = $request->user()->projects()
            ->with(['tasks', 'sessions.task'])
            ->orderBy('deadline')
            ->get();

        return ProjectResource::collection($projects);
    }

    public function store(StoreProjectRequest $request): JsonResponse
    {
        $project = $request->user()->projects()->create($request->validated());

        return ProjectResource::fresh($project)->response()->setStatusCode(201);
    }

    public function show(Project $project): ProjectResource
    {
        Gate::authorize('view', $project);

        return ProjectResource::fresh($project);
    }

    public function update(UpdateProjectRequest $request, Project $project): ProjectResource
    {
        Gate::authorize('update', $project);
        $project->update($request->validated());

        return ProjectResource::fresh($project);
    }

    public function destroy(Project $project): Response
    {
        Gate::authorize('delete', $project);
        $project->delete();

        return response()->noContent();
    }

    public function generatePlan(Project $project, ProjectTimetableGeneratorService $generator): JsonResponse
    {
        Gate::authorize('update', $project);

        return response()->json([
            'plan' => $generator->generate($project),
            'project' => ProjectResource::fresh($project),
        ]);
    }

    public function progress(Project $project, ProjectProgressCalculationService $progress): JsonResponse
    {
        Gate::authorize('view', $project);

        return response()->json($progress->calculate($project->fresh(['tasks', 'sessions'])));
    }
}
