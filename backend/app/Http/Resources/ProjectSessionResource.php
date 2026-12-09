<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ProjectSessionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'project_id' => $this->project_id,
            'project_task_id' => $this->project_task_id,
            'task' => $this->task ? ['id' => $this->task->id, 'title' => $this->task->title] : null,
            'title' => $this->title,
            'type' => $this->type,
            'scheduled_date' => $this->scheduled_date->toDateString(),
            'start_time' => substr($this->start_time, 0, 5),
            'end_time' => substr($this->end_time, 0, 5),
            'estimated_minutes' => $this->estimated_minutes,
            'status' => $this->status,
            'completed_at' => $this->completed_at?->toIso8601String(),
            'is_fixed' => (bool) $this->is_fixed,
            'is_locked' => (bool) $this->is_locked,
            'rescheduled_from_id' => $this->rescheduled_from_id,
            'reschedule_reason' => $this->reschedule_reason,
            'original_scheduled_date' => $this->original_scheduled_date?->toDateString(),
            'original_start_time' => $this->original_start_time ? substr($this->original_start_time, 0, 5) : null,
            'original_end_time' => $this->original_end_time ? substr($this->original_end_time, 0, 5) : null,
        ];
    }
}
