<?php

namespace App\Http\Requests;

use App\Models\CalendarEvent;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class CalendarEventRequest extends FormRequest
{
    /** Exam dates and project deadlines come from the exam / project themselves. */
    public const MANUAL_TYPES = ['lecture', 'dentist', 'job', 'unavailable', 'meeting', 'study', 'self_study', 'revision', 'project_work', 'past_paper', 'final_revision', 'final_review', 'project_review'];

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $creating = $this->isMethod('POST');
        $sometimes = $creating ? 'required' : 'sometimes';

        return [
            'title' => [$sometimes, 'string', 'max:255'],
            'event_type' => [$creating ? 'required' : 'prohibited', Rule::in(self::MANUAL_TYPES)],
            'start_at' => ['nullable', 'date'],
            'end_at' => ['nullable', 'date'],
            'estimated_minutes' => ['nullable', 'integer', 'min:5', 'max:720'],
            'priority' => ['sometimes', Rule::in(['Low', 'Medium', 'High'])],
            'is_fixed' => ['sometimes', 'boolean'],
            'is_locked' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'due_date' => ['nullable', 'date_format:Y-m-d'],
            'source_type' => ['nullable', Rule::in(['exam', 'project', 'manual'])],
            'source_id' => ['nullable', 'integer'],
            'category' => ['nullable', 'string', 'max:40'],
            'lesson_id' => ['nullable', 'integer'],
            'project_task_id' => ['nullable', 'integer'],
            'status' => ['sometimes', Rule::in(['Pending', 'In Progress', 'Completed', 'Missed', 'Cancelled'])],
            'auto_schedule' => ['sometimes', 'boolean'],
            'conflict_action' => ['nullable', Rule::in(['move', 'keep', 'cancel'])],
            'dry_run' => ['sometimes', 'boolean'],
            'confirm_overload' => ['sometimes', 'boolean'],
            'confirm_locked' => ['sometimes', 'boolean'],
            'confirmed' => ['sometimes', 'boolean'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if (! $this->isMethod('POST')) {
                return;
            }
            $type = $this->input('event_type');
            $hasTime = $this->filled('start_at') && $this->filled('end_at');
            if ($type && CalendarEvent::isFixedType($type) && ! $hasTime) {
                $v->errors()->add('start_at', 'Fixed events need a start and end time.');
            }
            if ($type && CalendarEvent::isWorkType($type) && ! $hasTime && ! $this->filled('estimated_minutes')) {
                $v->errors()->add('estimated_minutes', 'Give a start and end time, or an estimated duration.');
            }
        }];
    }
}
