<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('calendar_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('event_type', 40);
            $table->string('title');
            // Local wall-clock date-times in the user's timezone (same convention as session date + time columns).
            $table->dateTime('start_at');
            $table->dateTime('end_at');
            $table->boolean('is_fixed')->default(false);
            $table->boolean('is_locked')->default(false);
            $table->string('source_type', 30)->nullable();   // exam | project | manual
            $table->unsignedBigInteger('source_id')->nullable();
            $table->string('status', 20)->default('Pending'); // Pending | In Progress | Completed | Missed | Rescheduled | Cancelled
            $table->string('priority', 10)->default('Medium'); // Low | Medium | High
            $table->text('notes')->nullable();
            $table->date('due_date')->nullable();

            // Reschedule history (same idea as study_sessions / project_sessions)
            $table->unsignedBigInteger('rescheduled_from_id')->nullable()->index();
            $table->string('reschedule_reason')->nullable();
            $table->dateTime('original_start_at')->nullable();
            $table->dateTime('original_end_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'start_at']);
            $table->index('event_type');
            $table->index('status');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('calendar_events');
    }
};
