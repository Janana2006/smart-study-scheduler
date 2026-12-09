<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class UserSettingsController extends Controller
{
    /** PUT /api/user/settings */
    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'timezone' => ['sometimes', 'string', Rule::in(\DateTimeZone::listIdentifiers())],
            'clock_format' => ['sometimes', Rule::in(['12h', '24h'])],
            'daily_max_work_hours' => ['sometimes', 'numeric', 'min:1', 'max:16'],
            'sleep_start' => ['sometimes', 'date_format:H:i'],
            'sleep_end' => ['sometimes', 'date_format:H:i'],
        ]);

        $user = $request->user();
        $merged = array_merge($user->schedulingSettings(), $data);
        $toMin = fn (string $t) => ((int) substr($t, 0, 2)) * 60 + (int) substr($t, 3, 2);
        $sleep = ($toMin($merged['sleep_end']) - $toMin($merged['sleep_start']) + 1440) % 1440;
        if ($sleep < 240 || $sleep > 720) {
            throw ValidationException::withMessages(['sleep_end' => ['Sleep time must be between 4 and 12 hours.']]);
        }

        $user->update($data);

        return response()->json(['user' => AuthController::userData($user->refresh()), 'message' => 'Settings saved.']);
    }
}
