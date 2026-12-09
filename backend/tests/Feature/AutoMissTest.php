<?php

namespace Tests\Feature;

use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\Lesson;
use App\Models\ProjectSession;
use App\Models\StudySession;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\Concerns\MakesProjects;
use Tests\TestCase;

/** Work that is not completed 10 minutes after it ended is marked missed and moved to a free slot, automatically. */
class AutoMissTest extends TestCase
{
    use RefreshDatabase, MakesExams, MakesProjects;

    private const TODAY = '2026-12-07';

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function at(string $time): void
    {
        Carbon::setTestNow(self::TODAY.' '.$time.':00');
    }

    private function user(): User
    {
        $user = $this->makeUser();
        $user->update(['timezone' => 'UTC']);
        Sanctum::actingAs($user);

        return $user;
    }

    /** @return array{0:Exam,1:Lesson} */
    private function exam(User $user): array
    {
        $exam = $this->makeExam($user, ['exam_date' => '2027-01-30', 'study_start_date' => '2026-12-01']);

        return [$exam, $this->makeLesson($exam, ['title' => 'SQL', 'estimated_minutes' => 120])];
    }

    private function session(Exam $exam, Lesson $lesson, string $start = '10:00', string $end = '10:30', array $extra = []): StudySession
    {
        return $this->makeSession($exam, $lesson, array_merge([
            'scheduled_date' => self::TODAY, 'start_time' => $start.':00', 'end_time' => $end.':00', 'estimated_minutes' => 30,
        ], $extra));
    }

    public function test_work_is_not_touched_during_the_ten_minute_grace_period(): void
    {
        $user = $this->user();
        [$exam, $lesson] = $this->exam($user);
        $session = $this->session($exam, $lesson);       // 10:00 - 10:30

        $this->at('10:39');
        $this->postJson('/api/schedule/auto-miss')->assertOk()->assertJsonPath('missed', 0);

        $this->assertSame('Pending', $session->refresh()->status);
        $this->assertSame(1, StudySession::count());
    }

    public function test_an_uncompleted_session_is_missed_and_moved_to_a_free_slot_after_ten_minutes(): void
    {
        $user = $this->user();
        [$exam, $lesson] = $this->exam($user);
        $session = $this->session($exam, $lesson);       // 10:00 - 10:30

        $this->at('10:40');
        $this->postJson('/api/schedule/auto-miss')->assertOk()
            ->assertJsonPath('missed', 1)->assertJsonPath('moved', 1)->assertJsonPath('items.0.status', 'moved');

        $this->assertSame('Rescheduled', $session->refresh()->status);          // history kept
        $this->assertSame('Missed task', $session->reschedule_reason);

        $new = StudySession::where('status', 'Pending')->sole();
        $this->assertSame($lesson->id, $new->lesson_id);
        $this->assertSame($session->id, (int) $new->rescheduled_from_id);
        $this->assertSame(30, $new->estimated_minutes);
        // a free slot from now on: never in the past, never in the sleep window
        $this->assertGreaterThanOrEqual(self::TODAY.' 10:40', $new->scheduled_date->toDateString().' '.substr($new->start_time, 0, 5));
        $this->assertGreaterThanOrEqual('04:00', substr($new->start_time, 0, 5));
    }

    public function test_the_sweep_runs_once_only(): void
    {
        $user = $this->user();
        [$exam, $lesson] = $this->exam($user);
        $this->session($exam, $lesson);

        $this->at('10:45');
        $this->postJson('/api/schedule/auto-miss')->assertJsonPath('moved', 1);
        $this->postJson('/api/schedule/auto-miss')->assertJsonPath('missed', 0);

        $this->assertSame(2, StudySession::count());                            // original + one copy, no duplicates
    }

    public function test_completed_work_is_left_alone(): void
    {
        $user = $this->user();
        [$exam, $lesson] = $this->exam($user);
        $done = $this->session($exam, $lesson, '10:00', '10:30', ['status' => 'Completed']);

        $this->at('11:30');
        $this->postJson('/api/schedule/auto-miss')->assertJsonPath('missed', 0);

        $this->assertSame('Completed', $done->refresh()->status);
        $this->assertSame(1, StudySession::count());
    }

    public function test_locked_work_is_marked_missed_but_not_moved(): void
    {
        $user = $this->user();
        [$exam, $lesson] = $this->exam($user);
        $locked = $this->session($exam, $lesson, '10:00', '10:30', ['is_locked' => true]);

        $this->at('10:50');
        $this->postJson('/api/schedule/auto-miss')->assertJsonPath('missed', 1)->assertJsonPath('moved', 0);

        $this->assertSame('Missed', $locked->refresh()->status);
        $this->assertSame(1, StudySession::count());
    }

    public function test_project_sessions_and_manual_tasks_are_handled_too(): void
    {
        $user = $this->user();
        $project = $this->makeProject($user, ['start_date' => '2026-12-01', 'deadline' => '2027-01-30']);
        $projectSession = $this->makeProjectSession($project, $this->makeTask($project), [
            'scheduled_date' => self::TODAY, 'start_time' => '09:00:00', 'end_time' => '09:45:00', 'estimated_minutes' => 45,
        ]);
        $manual = CalendarEvent::create([
            'user_id' => $user->id, 'event_type' => 'study', 'title' => 'Extra practice', 'start_at' => self::TODAY.' 12:00', 'end_at' => self::TODAY.' 13:00',
            'status' => 'Pending', 'source_type' => 'manual',
        ]);
        $lecture = CalendarEvent::create([
            'user_id' => $user->id, 'event_type' => 'lecture', 'title' => 'Database lecture', 'start_at' => self::TODAY.' 08:00', 'end_at' => self::TODAY.' 09:00',
            'is_fixed' => true, 'status' => 'Pending',
        ]);

        $this->at('14:00');
        $this->getJson('/api/timetable/day?date='.self::TODAY)->assertOk()->assertJsonPath('auto_missed.moved', 2);

        $this->assertSame('Rescheduled', $projectSession->refresh()->status);
        $this->assertSame('Rescheduled', $manual->refresh()->status);
        $this->assertSame('Pending', $lecture->refresh()->status);              // lectures are never auto-missed
        $this->assertSame(1, ProjectSession::where('status', 'Pending')->count());
        $this->assertSame(1, CalendarEvent::where('event_type', 'study')->where('status', 'Pending')->count());
    }

    public function test_loading_the_calendar_also_sweeps(): void
    {
        $user = $this->user();
        [$exam, $lesson] = $this->exam($user);
        $session = $this->session($exam, $lesson);

        $this->at('11:00');
        $this->getJson('/api/calendar?start='.self::TODAY.'&end='.self::TODAY)->assertOk();

        $this->assertSame('Rescheduled', $session->refresh()->status);
    }

    public function test_the_artisan_command_sweeps_every_user(): void
    {
        $user = $this->makeUser();
        $user->update(['timezone' => 'UTC']);
        [$exam, $lesson] = $this->exam($user);
        $session = $this->session($exam, $lesson);

        $this->at('12:00');
        $this->artisan('sessions:auto-miss')->assertSuccessful();

        $this->assertSame('Rescheduled', $session->refresh()->status);
    }
}
