<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Self study tasks are calendar_events rows with event_type = self_study (one record, shown in the Self Study page,
 * the Timetable and the Calendar). These columns hold what a self-study task needs besides the shared fields.
 * Existing rows are untouched (every new column is nullable or has a default).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('calendar_events', function (Blueprint $table) {
            $table->string('category', 40)->nullable()->after('title');              // General learning, Reading, Coding practice...
            $table->unsignedInteger('estimated_minutes')->nullable()->after('end_at');
            $table->unsignedInteger('completed_minutes')->default(0)->after('estimated_minutes');
            $table->string('generation_type', 20)->default('manual')->after('completed_minutes'); // manual | automatic
        });
    }

    public function down(): void
    {
        Schema::table('calendar_events', function (Blueprint $table) {
            $table->dropColumn(['category', 'estimated_minutes', 'completed_minutes', 'generation_type']);
        });
    }
};
