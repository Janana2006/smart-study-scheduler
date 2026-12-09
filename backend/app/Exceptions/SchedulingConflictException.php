<?php

namespace App\Exceptions;

use Exception;
use Illuminate\Http\JsonResponse;

/**
 * Thrown when a requested time cannot be used (sleep time, occupied time, needs confirmation ...).
 * Renders as JSON with a machine readable `code`, the validation-style `errors` bag and any extra payload
 * (conflicts, suggestions, workload) so the frontend can offer alternatives.
 */
class SchedulingConflictException extends Exception
{
    public function __construct(
        string $message,
        public readonly string $errorCode,
        public readonly int $status = 422,
        public readonly array $payload = [],
        public readonly string $field = 'start_time',
    ) {
        parent::__construct($message);
    }

    public function render(): JsonResponse
    {
        return response()->json(array_merge([
            'message' => $this->getMessage(),
            'code' => $this->errorCode,
            'errors' => [$this->field => [$this->getMessage()]],
        ], $this->payload), $this->status);
    }
}
