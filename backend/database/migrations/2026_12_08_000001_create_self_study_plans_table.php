<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('self_study_plans', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->text('description')->nullable();
            $table->string('category', 40)->default('General learning');
            $table->string('priority', 10)->default('Medium');
            $table->date('start_date');
            $table->date('end_date');
            $table->decimal('daily_hours', 4, 1)->default(1);   // hours per day the user wants to spend on it
            $table->string('status', 20)->default('Active');    // Active | Archived (Completed is derived from the lessons)
            $table->timestamps();

            $table->index(['user_id', 'end_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('self_study_plans');
    }
};
