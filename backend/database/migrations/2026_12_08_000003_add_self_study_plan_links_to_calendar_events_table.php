<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A generated self-study session is a calendar_events row that points at its plan and lesson. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('calendar_events', function (Blueprint $table) {
            $table->unsignedBigInteger('self_study_plan_id')->nullable()->after('project_task_id')->index();
            $table->unsignedBigInteger('self_study_lesson_id')->nullable()->after('self_study_plan_id')->index();
        });
    }

    public function down(): void
    {
        Schema::table('calendar_events', function (Blueprint $table) {
            $table->dropColumn(['self_study_plan_id', 'self_study_lesson_id']);
        });
    }
};
