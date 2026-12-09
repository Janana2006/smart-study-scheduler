<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class LessonRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:5000'],
            'estimated_minutes' => ['required', 'integer', 'min:15', 'max:6000'],
            'difficulty' => ['required', 'in:Easy,Medium,Difficult'],
            'priority' => ['required', 'in:Low,Medium,High'],
            'display_order' => ['nullable', 'integer', 'min:0'],
        ];
    }
}
