<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lessons', function (Blueprint $table) {
            $table->id();
            $table->foreignId('exam_id')->constrained()->cascadeOnDelete();
            $table->string('title');
            $table->text('description')->nullable();
            $table->unsignedInteger('estimated_minutes');
            $table->unsignedInteger('completed_minutes')->default(0);
            $table->enum('difficulty', ['Easy', 'Medium', 'Difficult'])->default('Medium');
            $table->enum('priority', ['Low', 'Medium', 'High'])->default('Medium');
            $table->enum('status', ['Not started', 'In progress', 'Completed'])->default('Not started');
            $table->unsignedInteger('display_order')->default(0);
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index('status');
            $table->index(['exam_id', 'display_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lessons');
    }
};
