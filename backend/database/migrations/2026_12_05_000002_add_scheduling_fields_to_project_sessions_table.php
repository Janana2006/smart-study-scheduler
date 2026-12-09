<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_sessions', function (Blueprint $table) {
            $table->boolean('is_fixed')->default(false);
            $table->boolean('is_locked')->default(false);
            $table->unsignedBigInteger('rescheduled_from_id')->nullable()->index();
            $table->string('reschedule_reason')->nullable();
            $table->date('original_scheduled_date')->nullable();
            $table->time('original_start_time')->nullable();
            $table->time('original_end_time')->nullable();
        });

        // Add the "Rescheduled" status (original sessions are kept as history, never deleted).
        Schema::table('project_sessions', function (Blueprint $table) {
            $table->enum('status', ['Pending', 'In Progress', 'Completed', 'Missed', 'Skipped', 'Rescheduled'])
                ->default('Pending')->change();
        });
    }

    public function down(): void
    {
        Schema::table('project_sessions', function (Blueprint $table) {
            $table->dropColumn([
                'is_fixed', 'is_locked', 'rescheduled_from_id', 'reschedule_reason',
                'original_scheduled_date', 'original_start_time', 'original_end_time',
            ]);
        });
    }
};
