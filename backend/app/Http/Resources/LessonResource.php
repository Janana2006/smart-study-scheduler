<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class LessonResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'exam_id' => $this->exam_id,
            'title' => $this->title,
            'description' => $this->description,
            'estimated_minutes' => $this->estimated_minutes,
            'completed_minutes' => $this->completed_minutes,
            'progress_percent' => $this->estimated_minutes > 0
                ? round(min($this->completed_minutes, $this->estimated_minutes) / $this->estimated_minutes * 100, 1)
                : 0,
            'difficulty' => $this->difficulty,
            'priority' => $this->priority,
            'status' => $this->status,
            'display_order' => $this->display_order,
            'completed_at' => $this->completed_at?->toIso8601String(),
        ];
    }
}
