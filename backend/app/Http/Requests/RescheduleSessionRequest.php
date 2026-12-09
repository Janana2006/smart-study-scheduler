<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class RescheduleSessionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function after(): array
    {
        return [function (\Illuminate\Contracts\Validation\Validator $v) {
            $start = $this->input('start_time');
            $end = $this->input('end_time');
            if (is_string($start) && is_string($end) && ! $v->errors()->has('start_time') && ! $v->errors()->has('end_time')
                && \App\Support\TimeUtil::toMinutes($end) <= \App\Support\TimeUtil::toMinutes($start)) {
                $v->errors()->add('end_time', 'The end time must be after the start time.');
            }
        }];
    }

    public function rules(): array
    {
        return [
            'scheduled_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today'],
            'start_time' => ['required', 'date_format:H:i'],
            'end_time' => ['required', 'regex:/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/'], // 24:00 = midnight, the end of the work day
            'confirm_overload' => ['sometimes', 'boolean'],
            'confirm_locked' => ['sometimes', 'boolean'],
        ];
    }
}
