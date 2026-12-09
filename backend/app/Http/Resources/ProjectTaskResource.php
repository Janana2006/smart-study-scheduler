<?php

namespace App\Http\Resources;

use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProjectTaskResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $overdue = $this->due_date
            && $this->due_date->copy()->startOfDay()->lt(Carbon::today())
            && ! in_array($this->status, ['Completed', 'Skipped'], true);

        return [
            'id' => $this->id,
            'project_id' => $this->project_id,
            'title' => $this->title,
            'description' => $this->description,
            'estimated_minutes' => $this->estimated_minutes,
            'completed_minutes' => $this->completed_minutes,
            'progress_percent' => $this->estimated_minutes > 0
                ? round(min($this->completed_minutes, $this->estimated_minutes) / $this->estimated_minutes * 100, 1)
                : 0,
            'priority' => $this->priority,
            'status' => $this->status,
            'due_date' => $this->due_date?->toDateString(),
            'is_overdue' => $overdue,
            'display_order' => $this->display_order,
            'completed_at' => $this->completed_at?->toIso8601String(),
        ];
    }
}
