<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\CalendarController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\UserSettingsController;
use App\Http\Controllers\ExamController;
use App\Http\Controllers\LessonController;
use App\Http\Controllers\SelfStudyController;
use App\Http\Controllers\SelfStudyPlanController;
use App\Http\Controllers\StudySessionController;
use App\Http\Controllers\TimetableController;
use Illuminate\Support\Facades\Route;

Route::post('register', [AuthController::class, 'register'])->middleware('throttle:20,1');
Route::post('login', [AuthController::class, 'login'])->middleware('throttle:20,1');

Route::middleware('auth:sanctum')->group(function () {
    Route::post('logout', [AuthController::class, 'logout']);
    Route::get('user', [AuthController::class, 'user']);
    Route::put('user/settings', [UserSettingsController::class, 'update']);

    // Calendar, fixed events, free slots, workload and live dashboard header
    Route::get('dashboard/now', [DashboardController::class, 'now']);
    Route::get('dashboard', [DashboardController::class, 'show']);
    Route::get('dashboard/today', [DashboardController::class, 'today']);
    Route::get('dashboard/progress', [DashboardController::class, 'progress']);
    Route::get('dashboard/deadlines', [DashboardController::class, 'deadlines']);
    Route::get('dashboard/missed', [DashboardController::class, 'missed']);
    Route::get('calendar', [CalendarController::class, 'index']);
    Route::get('calendar/upcoming', [CalendarController::class, 'upcoming']);
    Route::get('calendar/free-slots', [CalendarController::class, 'freeSlots']);
    Route::get('calendar/daily-workload', [CalendarController::class, 'dailyWorkload']);
    Route::post('calendar/events', [CalendarController::class, 'store']);
    Route::put('calendar/events/{event}', [CalendarController::class, 'update']);
    Route::delete('calendar/events/{event}', [CalendarController::class, 'destroy']);
    Route::post('calendar/events/{event}/resolve-conflicts', [CalendarController::class, 'resolveConflicts']);
    Route::post('calendar/events/{event}/lock', [CalendarController::class, 'lock']);
    Route::post('calendar/events/{event}/unlock', [CalendarController::class, 'unlock']);
    Route::post('calendar/rebalance', [CalendarController::class, 'rebalance']);

    // Self study: one calendar_events row (event_type = self_study), shown here, in the Timetable and in the Calendar.
    // Self-study plans: a goal with an end date, hours per day and lessons. The system schedules the lessons as sessions.
    Route::get('self-study/plans', [SelfStudyPlanController::class, 'index']);
    Route::post('self-study/plans', [SelfStudyPlanController::class, 'store']);
    Route::get('self-study/plans/{plan}', [SelfStudyPlanController::class, 'show'])->whereNumber('plan');
    Route::get('self-study/plans/{plan}/progress', [SelfStudyPlanController::class, 'progress'])->whereNumber('plan');
    Route::put('self-study/plans/{plan}', [SelfStudyPlanController::class, 'update'])->whereNumber('plan');
    Route::delete('self-study/plans/{plan}', [SelfStudyPlanController::class, 'destroy'])->whereNumber('plan');
    Route::post('self-study/plans/{plan}/generate', [SelfStudyPlanController::class, 'generate'])->whereNumber('plan');
    Route::post('self-study/plans/{plan}/lessons', [SelfStudyPlanController::class, 'storeLesson'])->whereNumber('plan');
    Route::put('self-study/plans/{plan}/lessons/{lesson}', [SelfStudyPlanController::class, 'updateLesson'])->whereNumber('plan')->whereNumber('lesson');
    Route::delete('self-study/plans/{plan}/lessons/{lesson}', [SelfStudyPlanController::class, 'destroyLesson'])->whereNumber('plan')->whereNumber('lesson');

    Route::get('self-study/progress', [SelfStudyController::class, 'progress']);
    Route::get('self-study/activity', [SelfStudyController::class, 'activity']);
    Route::get('self-study/summary', [SelfStudyController::class, 'summary']);
    Route::get('self-study/upcoming', [SelfStudyController::class, 'upcoming']);
    Route::get('self-study/free-slots', [SelfStudyController::class, 'freeSlots']);
    Route::get('self-study', [SelfStudyController::class, 'index']);
    Route::post('self-study', [SelfStudyController::class, 'store']);
    Route::get('self-study/{id}', [SelfStudyController::class, 'show'])->whereNumber('id');
    Route::put('self-study/{id}', [SelfStudyController::class, 'update'])->whereNumber('id');
    Route::delete('self-study/{id}', [SelfStudyController::class, 'destroy'])->whereNumber('id');
    Route::post('self-study/{id}/complete', [SelfStudyController::class, 'complete'])->whereNumber('id');
    Route::post('self-study/{id}/uncomplete', [SelfStudyController::class, 'uncomplete'])->whereNumber('id');
    Route::post('self-study/{id}/miss', [SelfStudyController::class, 'miss'])->whereNumber('id');
    Route::post('self-study/{id}/reschedule', [SelfStudyController::class, 'reschedule'])->whereNumber('id');

    // Daily timetable: the same records as the calendar. {entry} = study-12 | project-5 | event-9
    Route::post('schedule/auto-miss', [TimetableController::class, 'autoMissSweep']);
    Route::get('timetable/day', [TimetableController::class, 'day']);
    Route::post('timetable/manual', [TimetableController::class, 'manual']);
    Route::put('timetable/{entry}', [TimetableController::class, 'update']);
    Route::post('timetable/{entry}/complete', [TimetableController::class, 'complete']);
    Route::post('timetable/{entry}/uncomplete', [TimetableController::class, 'uncomplete']);
    Route::post('timetable/{entry}/miss', [TimetableController::class, 'miss']);
    Route::post('timetable/{entry}/reschedule', [TimetableController::class, 'reschedule']);

    Route::apiResource('exams', ExamController::class);
    Route::post('exams/{exam}/generate-study-plan', [ExamController::class, 'generatePlan']);
    Route::get('exams/{exam}/progress', [ExamController::class, 'progress']);

    Route::get('exams/{exam}/lessons', [LessonController::class, 'index']);
    Route::post('exams/{exam}/lessons', [LessonController::class, 'store']);
    Route::get('lessons/{lesson}', [LessonController::class, 'show']);
    Route::put('lessons/{lesson}', [LessonController::class, 'update']);
    Route::delete('lessons/{lesson}', [LessonController::class, 'destroy']);
    Route::post('lessons/{lesson}/complete', [LessonController::class, 'complete']);

    Route::get('exams/{exam}/study-sessions', [StudySessionController::class, 'index']);
    Route::get('exams/{exam}/today', [StudySessionController::class, 'today']);
    Route::post('study-sessions/{studySession}/complete', [StudySessionController::class, 'complete']);
    Route::post('study-sessions/{studySession}/uncomplete', [StudySessionController::class, 'uncomplete']);
    Route::post('study-sessions/{studySession}/miss', [StudySessionController::class, 'miss']);
    Route::post('study-sessions/{studySession}/reschedule', [StudySessionController::class, 'reschedule']);
    Route::post('study-sessions/{studySession}/lock', [StudySessionController::class, 'lock']);
    Route::post('study-sessions/{studySession}/unlock', [StudySessionController::class, 'unlock']);
});

// Project Management module (separate from the exam routes above)
require __DIR__.'/projects.php';
