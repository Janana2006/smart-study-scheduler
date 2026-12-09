<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreExamRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // ownership is enforced by policies in the controller
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'subject' => ['required', 'string', 'max:255'],
            'exam_date' => ['required', 'date', 'after:today'],
            'exam_time' => ['nullable', 'date_format:H:i'],
            'study_start_date' => ['required', 'date', 'before:exam_date'],
            'final_revision_days' => ['required', 'integer', 'between:1,5'],
            'daily_max_study_hours' => ['required', 'numeric', 'gt:0', 'max:12'],
        ];
    }
}
