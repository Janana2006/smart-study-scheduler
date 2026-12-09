<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StoreProjectRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // ownership is enforced by policies
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:5000'],
            'project_type' => ['required', 'string', 'max:100'],
            'start_date' => ['required', 'date', 'before:deadline'],
            'deadline' => ['required', 'date', 'after:today'],
            'daily_target_hours' => ['required', 'numeric', 'gt:0', 'max:12'],
            'final_review_days' => ['sometimes', 'integer', 'between:1,3'],
            'priority' => ['required', 'in:Low,Medium,High'],
            'status' => ['sometimes', 'in:Active,On hold,Completed'],
        ];
    }
}
