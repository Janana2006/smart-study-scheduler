<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('study_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_id')->constrained()->cascadeOnDelete();
            $table->foreignId('lesson_id')->nullable()->constrained()->cascadeOnDelete();
            $table->enum('type', ['Study', 'Revision', 'Final Revision', 'Past Paper'])->default('Study');
            $table->string('title');
            $table->date('scheduled_date');
            $table->time('start_time');
            $table->time('end_time');
            $table->unsignedInteger('estimated_minutes');
            $table->enum('status', ['Pending', 'In Progress', 'Completed', 'Missed', 'Skipped'])->default('Pending');
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index('scheduled_date');
            $table->index('status');
            $table->index(['exam_id', 'scheduled_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('study_sessions');
    }
};
