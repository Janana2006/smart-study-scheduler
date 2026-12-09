<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('projects', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->string('project_type', 100);
            $table->date('start_date');
            $table->date('deadline');
            $table->decimal('daily_target_hours', 4, 2);
            $table->unsignedTinyInteger('final_review_days')->default(2);
            $table->enum('priority', ['Low', 'Medium', 'High'])->default('Medium');
            $table->enum('status', ['Active', 'On hold', 'Completed'])->default('Active');
            $table->timestamps();

            $table->index('deadline');
            $table->index('status');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('projects');
    }
};
