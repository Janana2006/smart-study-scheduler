<?php

use App\Http\Controllers\ProjectController;
use App\Http\Controllers\ProjectSessionController;
use App\Http\Controllers\ProjectTaskController;
use Illuminate\Support\Facades\Route;

// Project Management module. Loaded from routes/api.php (so the /api prefix and api middleware apply).
Route::middleware('auth:sanctum')->group(function () {
    Route::apiResource('projects', ProjectController::class);
    Route::post('projects/{project}/generate-plan', [ProjectController::class, 'generatePlan']);
    Route::get('projects/{project}/progress', [ProjectController::class, 'progress']);

    Route::get('projects/{project}/tasks', [ProjectTaskController::class, 'index']);
    Route::post('projects/{project}/tasks', [ProjectTaskController::class, 'store']);
    Route::get('project-tasks/{task}', [ProjectTaskController::class, 'show']);
    Route::put('project-tasks/{task}', [ProjectTaskController::class, 'update']);
    Route::delete('project-tasks/{task}', [ProjectTaskController::class, 'destroy']);
    Route::post('project-tasks/{task}/complete', [ProjectTaskController::class, 'complete']);
    Route::post('project-tasks/{task}/uncomplete', [ProjectTaskController::class, 'uncomplete']);
    Route::post('project-tasks/{task}/miss', [ProjectTaskController::class, 'miss']);
    Route::post('project-tasks/{task}/reschedule', [ProjectTaskController::class, 'reschedule']);

    Route::get('projects/{project}/sessions', [ProjectSessionController::class, 'index']);
    Route::get('projects/{project}/today', [ProjectSessionController::class, 'today']);
    Route::post('project-sessions/{projectSession}/complete', [ProjectSessionController::class, 'complete']);
    Route::post('project-sessions/{projectSession}/uncomplete', [ProjectSessionController::class, 'uncomplete']);
    Route::post('project-sessions/{projectSession}/reschedule', [ProjectSessionController::class, 'reschedule']);
    Route::post('project-sessions/{projectSession}/lock', [ProjectSessionController::class, 'lock']);
    Route::post('project-sessions/{projectSession}/unlock', [ProjectSessionController::class, 'unlock']);
});
