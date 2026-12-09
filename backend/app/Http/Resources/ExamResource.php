<?php

namespace App\Http\Resources;

use App\Models\Exam;
use App\Services\ProgressCalculationService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ExamResource extends JsonResource
{
    /** Fresh copy of an exam with all relations, for responses after a write. */
    public static function fresh(Exam $exam): self
    {
        return new self($exam->fresh(['lessons', 'studySessions.lesson']));
    }

    public function toArray(Request $request): array
    {
        $this->resource->loadMissing(['lessons', 'studySessions.lesson']);

        $today = Carbon::today()->toDateString();
        $key = fn ($s) => $s->scheduled_date->toDateString().' '.$s->start_time;

        $sessions = $this->studySessions->where('status', '!=', 'Rescheduled')->sortBy($key)->values();
        $upcoming = $sessions->filter(fn ($s) => in_array($s->status, ['Pending', 'In Progress'], true)
            && $s->scheduled_date->toDateString() >= $today)->take(5)->values();
        $missed = $sessions->where('status', 'Missed')->sortByDesc($key)->take(5)->values();

        $data = [
            'id' => $this->id,
            'name' => $this->name,
            'subject' => $this->subject,
            'exam_date' => $this->exam_date->toDateString(),
            'exam_time' => $this->exam_time ? substr($this->exam_time, 0, 5) : null,
            'study_start_date' => $this->study_start_date->toDateString(),
            'final_revision_days' => $this->final_revision_days,
            'daily_max_study_hours' => $this->daily_max_study_hours,
            'progress' => app(ProgressCalculationService::class)->calculate($this->resource),
            'upcoming_sessions' => StudySessionResource::collection($upcoming),
            'missed_sessions' => StudySessionResource::collection($missed),
        ];

        if (! $request->routeIs('exams.index')) {
            $data['lessons'] = LessonResource::collection(
                $this->lessons->sortBy([['display_order', 'asc'], ['id', 'asc']])->values()
            );
            $data['study_sessions'] = StudySessionResource::collection($sessions);
        }

        return $data;
    }
}
