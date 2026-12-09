<?php

namespace App\Http\Resources;

use App\Models\Project;
use App\Services\ProjectProgressCalculationService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProjectResource extends JsonResource
{
    /** Fresh copy of a project with all relations, for responses after a write. */
    public static function fresh(Project $project): self
    {
        return new self($project->fresh(['tasks', 'sessions.task']));
    }

    public function toArray(Request $request): array
    {
        $this->resource->loadMissing(['tasks', 'sessions.task']);

        $service = app(ProjectProgressCalculationService::class);
        $today = Carbon::today();
        $key = fn ($s) => $s->scheduled_date->toDateString().' '.$s->start_time;

        $sessions = $this->sessions->where('status', '!=', 'Rescheduled')->sortBy($key)->values();
        $tasks = $this->tasks->sortBy([['display_order', 'asc'], ['id', 'asc']])->values();

        $upcoming = $sessions->filter(fn ($s) => in_array($s->status, ['Pending', 'In Progress'], true)
            && $s->scheduled_date->toDateString() >= $today->toDateString())->take(5)->values();

        $data = [
            'id' => $this->id,
            'name' => $this->name,
            'description' => $this->description,
            'project_type' => $this->project_type,
            'start_date' => $this->start_date->toDateString(),
            'deadline' => $this->deadline->toDateString(),
            'daily_target_hours' => $this->daily_target_hours,
            'final_review_days' => $this->final_review_days,
            'priority' => $this->priority,
            'status' => $this->status,
            'progress' => $service->calculate($this->resource),
            'upcoming_sessions' => ProjectSessionResource::collection($upcoming),
            'missed_tasks' => ProjectTaskResource::collection($tasks->where('status', 'Missed')->take(5)->values()),
            'overdue_tasks' => ProjectTaskResource::collection(
                $service->overdue($tasks->where('status', '!=', 'Missed'), $today)->take(5)->values()
            ),
        ];

        if (! $request->routeIs('projects.index')) {
            $data['tasks'] = ProjectTaskResource::collection($tasks);
            $data['sessions'] = ProjectSessionResource::collection($sessions);
        }

        return $data;
    }
}
