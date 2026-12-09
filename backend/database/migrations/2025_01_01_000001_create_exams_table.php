<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('exams', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('subject');
            $table->date('exam_date');
            $table->time('exam_time')->nullable();
            $table->date('study_start_date');
            $table->unsignedTinyInteger('final_revision_days');
            $table->decimal('daily_max_study_hours', 4, 2);
            $table->timestamps();

            $table->index('exam_date');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('exams');
    }
};
