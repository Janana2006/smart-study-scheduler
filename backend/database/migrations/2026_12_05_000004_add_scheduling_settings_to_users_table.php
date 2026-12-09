<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('timezone', 64)->default('Asia/Colombo');
            $table->string('clock_format', 3)->default('24h');          // 12h | 24h
            $table->decimal('daily_max_work_hours', 4, 2)->default(8);
            $table->time('sleep_start')->default('00:00:00');
            $table->time('sleep_end')->default('04:00:00');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['timezone', 'clock_format', 'daily_max_work_hours', 'sleep_start', 'sleep_end']);
        });
    }
};
