<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_sessions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('project_task_id')->nullable()->constrained('project_tasks')->cascadeOnDelete();
            $table->enum('type', ['Work', 'Final Review', 'Submission Prep'])->default('Work');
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
            $table->index(['project_id', 'scheduled_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_sessions');
    }
};
