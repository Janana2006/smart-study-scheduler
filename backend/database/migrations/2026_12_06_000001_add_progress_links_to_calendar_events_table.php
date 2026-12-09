<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A manual task (a calendar_events row) can be linked to an exam lesson or a project task.
 * Completing it then updates that lesson / task, so exam and project progress stay correct.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('calendar_events', function (Blueprint $table) {
            $table->unsignedBigInteger('lesson_id')->nullable()->after('source_id')->index();
            $table->unsignedBigInteger('project_task_id')->nullable()->after('lesson_id')->index();
        });
    }

    public function down(): void
    {
        Schema::table('calendar_events', function (Blueprint $table) {
            $table->dropColumn(['lesson_id', 'project_task_id']);
        });
    }
};
