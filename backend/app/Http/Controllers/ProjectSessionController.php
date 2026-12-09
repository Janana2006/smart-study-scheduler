<?php

namespace App\Http\Controllers;

use App\Http\Resources\ProjectResource;
use App\Http\Resources\ProjectSessionResource;
use App\Models\Project;
use App\Models\ProjectSession;
use App\Http\Requests\RescheduleSessionRequest;
use App\Services\ConflictResolutionService;
use App\Services\ProjectTaskService;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class ProjectSessionController extends Controller
{
    public function __construct(private ProjectTaskService $service, private ConflictResolutionService $resolver)
    {
    }

    public function index(Request $request, Project $project)
    {
        Gate::authorize('view', $project);

        $query = $project->sessions()->with('task');
        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        return ProjectSessionResource::collection(
            $query->orderBy('scheduled_date')->orderBy('start_time')->get()
        );
    }

    public function today(Project $project): JsonResponse
    {
        Gate::authorize('view', $project);

        $date = Carbon::today()->toDateString();
        $sessions = $project->sessions()->with('task')
            ->whereDate('scheduled_date', $date)
            ->orderBy('start_time')
            ->get();

        return response()->json([
            'date' => $date,
            'sessions' => ProjectSessionResource::collection($sessions),
        ]);
    }

    public function complete(ProjectSession $projectSession): JsonResponse
    {
        Gate::authorize('update', $projectSession);

        return $this->respond($this->service->completeSession($projectSession), 'Session completed.');
    }

    public function uncomplete(ProjectSession $projectSession): JsonResponse
    {
        Gate::authorize('update', $projectSession);

        return $this->respond($this->service->uncompleteSession($projectSession), 'Session marked pending again.');
    }

    /** POST /api/project-sessions/{session}/reschedule - history kept, original becomes "Rescheduled". */
    public function reschedule(RescheduleSessionRequest $request, ProjectSession $projectSession): JsonResponse
    {
        Gate::authorize('update', $projectSession);

        $new = $this->resolver->reschedule(
            $projectSession, $request->validated('scheduled_date'), $request->validated('start_time'), $request->validated('end_time'),
            ['confirm_overload' => $request->boolean('confirm_overload'), 'confirm_locked' => $request->boolean('confirm_locked')]
        );

        return $this->respond($new, 'Session rescheduled.');
    }

    public function lock(ProjectSession $projectSession): JsonResponse
    {
        Gate::authorize('update', $projectSession);
        $projectSession->update(['is_locked' => true]);

        return $this->respond($projectSession->refresh(), 'Session locked.');
    }

    public function unlock(ProjectSession $projectSession): JsonResponse
    {
        Gate::authorize('update', $projectSession);
        $projectSession->update(['is_locked' => false]);

        return $this->respond($projectSession->refresh(), 'Session unlocked.');
    }

    private function respond(ProjectSession $session, string $message): JsonResponse
    {
        return response()->json([
            'message' => $message,
            'session' => new ProjectSessionResource($session->load('task')),
            'project' => ProjectResource::fresh($session->project),
        ]);
    }
}
