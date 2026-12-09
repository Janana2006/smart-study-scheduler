<?php

namespace App\Http\Requests;

class UpdateProjectRequest extends StoreProjectRequest
{
    public function rules(): array
    {
        $rules = parent::rules();
        // a finished project may keep a deadline that has already passed
        $rules['deadline'] = ['required', 'date', 'after:start_date'];

        return $rules;
    }
}
