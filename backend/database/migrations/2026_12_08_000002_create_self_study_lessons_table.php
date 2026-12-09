<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('self_study_lessons', function (Blueprint $table) {
            $table->id();
            $table->foreignId('plan_id')->constrained('self_study_plans')->cascadeOnDelete();
            $table->string('title');
            $table->text('description')->nullable();
            $table->unsignedInteger('estimated_minutes');
            $table->unsignedInteger('completed_minutes')->default(0);
            $table->string('priority', 10)->default('Medium');
            $table->string('status', 20)->default('Not started'); // Not started | In progress | Completed
            $table->unsignedInteger('display_order')->default(0);
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['plan_id', 'display_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('self_study_lessons');
    }
};
