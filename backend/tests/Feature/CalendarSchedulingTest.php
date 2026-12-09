<?php

namespace Tests\Feature;

use App\Models\CalendarEvent;
use App\Models\Exam;
use App\Models\Project;
use App\Models\ProjectSession;
use App\Models\StudySession;
use App\Models\User;
use App\Services\DailyWorkloadService;
use App\Services\FreeSlotFinderService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\Concerns\MakesProjects;
use Tests\TestCase;

class CalendarSchedulingTest extends TestCase
{
    use RefreshDatabase, MakesExams, MakesProjects;

    private const TODAY = '2026-12-07';   // Monday
    private const DAY = '2026-12-08';     // the day most tests schedule on

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(self::TODAY.' 06:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function user(array $settings = []): User
    {
        $user = $this->makeUser();
        $user->update(array_merge(['timezone' => 'UTC'], $settings));
        Sanctum::actingAs($user);

        return $user;
    }

    private function lecture(string $date = self::DAY, string $from = '19:00', string $to = '21:00', array $extra = []): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/calendar/events', array_merge([
            'title' => 'Database lecture', 'event_type' => 'lecture',
            'start_at' => "$date $from", 'end_at' => "$date $to", 'conflict_action' => 'move',
        ], $extra));
    }

    private function study(Exam $exam, string $start, string $end, array $o = []): StudySession
    {
        return $this->makeSession($exam, $this->makeLesson($exam, ['title' => $o['lesson'] ?? 'SQL']), array_merge([
            'scheduled_date' => self::DAY, 'start_time' => "$start:00", 'end_time' => "$end:00",
            'estimated_minutes' => (int) ((strtotime($end) - strtotime($start)) / 60), 'title' => 'SQL study',
        ], array_diff_key($o, ['lesson' => 1])));
    }

    /** Every pending/completed session of the user as [date, startMin, endMin]. */
    private function allSlots(User $user): array
    {
        $rows = [];
        foreach (StudySession::whereHas('exam', fn ($q) => $q->where('user_id', $user->id))->whereIn('status', ['Pending', 'In Progress', 'Completed'])->get() as $s) {
            $rows[] = [$s->scheduled_date->toDateString(), $this->min($s->start_time), $this->min($s->end_time), $s->title];
        }
        foreach (ProjectSession::whereHas('project', fn ($q) => $q->where('user_id', $user->id))->whereIn('status', ['Pending', 'In Progress', 'Completed'])->get() as $s) {
            $rows[] = [$s->scheduled_date->toDateString(), $this->min($s->start_time), $this->min($s->end_time), $s->title];
        }

        return $rows;
    }

    private function min(string $t): int
    {
        return ((int) substr($t, 0, 2)) * 60 + (int) substr($t, 3, 2);
    }

    // ------------------------------------------------------------------ fixed events

    public function test_lecture_is_saved_as_a_fixed_event(): void
    {
        $this->user();

        $this->lecture()->assertCreated()
            ->assertJsonPath('event.is_fixed', true)
            ->assertJsonPath('event.kind', 'fixed')
            ->assertJsonPath('event.event_type', 'lecture');

        $this->assertDatabaseHas('calendar_events', ['event_type' => 'lecture', 'is_fixed' => true]);
    }

    public function test_fixed_events_cannot_be_moved_without_confirmation(): void
    {
        $this->user();
        $id = $this->lecture()->json('event.source_id');

        $this->putJson("/api/calendar/events/$id", ['start_at' => self::DAY.' 20:00', 'end_at' => self::DAY.' 22:00'])
            ->assertStatus(409)->assertJsonPath('code', 'fixed_move_confirmation_required');

        $this->assertSame('19:00', CalendarEvent::find($id)->start_at->format('H:i'));
    }

    public function test_generated_sessions_never_overlap_lectures_or_appointments_or_sleep(): void
    {
        $user = $this->user();
        $this->lecture(self::DAY, '08:00', '12:00')->assertCreated();
        $this->postJson('/api/calendar/events', ['title' => 'Dentist', 'event_type' => 'dentist', 'start_at' => self::DAY.' 13:00', 'end_at' => self::DAY.' 14:00'])->assertCreated();

        $exam = $this->makeExam($user, ['daily_max_study_hours' => 6, 'study_start_date' => self::DAY]);
        $this->makeLesson($exam, ['estimated_minutes' => 600]);
        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();

        $slots = $this->allSlots($user);
        $this->assertNotEmpty($slots);
        foreach ($slots as [$date, $s, $e]) {
            $this->assertGreaterThanOrEqual(240, $s, 'work starts after the sleep window');
            $this->assertLessThanOrEqual(1440, $e);
            if ($date === self::DAY) {
                $this->assertTrue($e <= 480 - 15 || $s >= 720 + 15, 'not inside the lecture or its break');
                $this->assertTrue($e <= 780 - 15 || $s >= 840 + 15, 'not inside the dentist appointment');
            }
        }
    }

    public function test_work_is_never_placed_in_sleep_time(): void
    {
        $user = $this->user();

        $this->postJson('/api/calendar/events', [
            'title' => 'Night study', 'event_type' => 'study', 'start_at' => self::DAY.' 02:00', 'end_at' => self::DAY.' 03:00',
        ])->assertStatus(422)->assertJsonPath('code', 'sleep_time')->assertJsonStructure(['suggestions']);

        $finder = app(FreeSlotFinderService::class);
        foreach ([0, 1, 2, 3] as $hour) {
            $this->assertNull($finder->findSlot($user, self::DAY, 30, ['earliest' => 0, 'latest' => 240]));
        }
        $this->assertTrue($finder->isInSleep($user, 0, 60));
        $this->assertFalse($finder->isInSleep($user, 240, 300));
    }

    // ------------------------------------------------------------------ free time

    public function test_lecture_free_day_offers_the_whole_awake_day(): void
    {
        $user = $this->user();

        $windows = app(FreeSlotFinderService::class)->freeWindows($user, '2026-12-09');
        $this->assertSame([[240, 1440]], $windows);

        $this->getJson('/api/calendar/free-slots?date=2026-12-09&minutes=60')->assertOk()
            ->assertJsonPath('free_slots.0.start_time', '04:00')->assertJsonPath('free_slots.0.end_time', '24:00');
    }

    public function test_lecture_day_offers_time_before_and_after_the_lecture(): void
    {
        $user = $this->user();
        $this->lecture()->assertCreated();

        $windows = app(FreeSlotFinderService::class)->freeWindows($user, self::DAY);
        $this->assertCount(2, $windows);
        $this->assertSame(240, $windows[0][0]);
        $this->assertSame(19 * 60 - 15, $windows[0][1]);   // break before the lecture
        $this->assertSame(21 * 60 + 15, $windows[1][0]);   // break after the lecture
        $this->assertSame(1440, $windows[1][1]);
    }

    public function test_free_slots_never_overlap_events_or_sleep(): void
    {
        $this->user();
        $this->lecture(self::DAY, '10:00', '12:00')->assertCreated();

        $slots = $this->getJson('/api/calendar/free-slots?start='.self::DAY.'&end='.self::DAY.'&minutes=30')->assertOk()->json('free_slots');
        foreach ($slots as $s) {
            $this->assertGreaterThanOrEqual(240, $this->min($s['start_time']));
            $this->assertTrue($s['end_time'] === '24:00' || $this->min($s['end_time']) <= 1440);
            $this->assertFalse($this->min($s['start_time']) < 735 && $this->min($s['end_time']) > 585, 'overlaps the lecture');
        }
    }

    // ------------------------------------------------------------------ lecture conflicts + postponement

    public function test_new_lecture_moves_conflicting_incomplete_work_and_keeps_history(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user);
        $session = $this->study($exam, '19:00', '20:00');

        $res = $this->lecture()->assertCreated();
        $res->assertJsonPath('summary.moved_count', 1)
            ->assertJsonPath('summary.notice', 'This work was moved because a lecture was scheduled at that time.');

        $session->refresh();
        $this->assertSame('Rescheduled', $session->status);                   // history kept
        $this->assertSame('Lecture conflict', $session->reschedule_reason);   // reason stored

        $new = StudySession::where('rescheduled_from_id', $session->id)->firstOrFail();
        $this->assertSame('Pending', $new->status);
        $this->assertSame($session->lesson_id, $new->lesson_id);              // same lesson / exam
        $this->assertSame($exam->id, $new->exam_id);
        $this->assertSame(60, $new->estimated_minutes);
        $this->assertSame(self::DAY, $new->original_scheduled_date->toDateString());
        $this->assertSame('19:00', substr($new->original_start_time, 0, 5));
        $this->assertTrue($this->min($new->start_time) >= 21 * 60 + 15 || $new->scheduled_date->toDateString() > self::DAY);

        $this->assertDatabaseHas('progress_logs', ['study_session_id' => $session->id, 'action' => 'session_rescheduled']);
        $this->assertDatabaseHas('calendar_events', ['event_type' => 'lecture', 'start_at' => self::DAY.' 19:00:00']); // lecture untouched
    }

    public function test_conflicts_are_shown_before_saving_and_cancel_keeps_the_old_schedule(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user);
        $session = $this->study($exam, '19:00', '20:00');

        $this->lecture(self::DAY, '19:00', '21:00', ['conflict_action' => null])
            ->assertStatus(409)->assertJsonPath('code', 'conflicts_found')
            ->assertJsonPath('conflicts.movable.0.title', 'SQL study');
        $this->assertSame(0, CalendarEvent::count());

        $this->lecture(self::DAY, '19:00', '21:00', ['conflict_action' => 'cancel'])->assertOk()->assertJsonPath('cancelled', true);
        $this->assertSame(0, CalendarEvent::count());
        $this->assertSame('Pending', $session->refresh()->status);
        $this->assertSame('19:00', substr($session->start_time, 0, 5));
    }

    public function test_keep_conflict_saves_the_event_and_leaves_the_work(): void
    {
        $user = $this->user();
        $session = $this->study($this->makeExam($user), '19:00', '20:00');

        $this->lecture(self::DAY, '19:00', '21:00', ['conflict_action' => 'keep'])->assertCreated();
        $this->assertSame('Pending', $session->refresh()->status);

        $day = collect($this->getJson('/api/calendar?start='.self::DAY.'&end='.self::DAY)->assertOk()->json('events'));
        $this->assertTrue($day->firstWhere('id', 'study-'.$session->id)['has_conflict']);
    }

    public function test_completed_and_locked_sessions_are_never_moved_automatically(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user);
        $done = $this->study($exam, '19:00', '20:00', ['status' => 'Completed', 'completed_at' => now()]);
        $locked = $this->study($exam, '20:10', '21:00', ['is_locked' => true, 'title' => 'Locked study']);

        $res = $this->lecture(self::DAY, '19:00', '21:00')->assertCreated();
        $res->assertJsonPath('summary.moved_count', 0);

        $this->assertSame('Completed', $done->refresh()->status);
        $this->assertSame('19:00', substr($done->start_time, 0, 5));
        $this->assertSame('Pending', $locked->refresh()->status);
        $this->assertSame('20:10', substr($locked->start_time, 0, 5));
    }

    public function test_dentist_appointment_moves_conflicting_work(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user);
        $session = $this->study($exam, '05:00', '06:00');

        $this->postJson('/api/calendar/events', [
            'title' => 'Dentist', 'event_type' => 'dentist', 'start_at' => self::DAY.' 05:00', 'end_at' => self::DAY.' 06:00', 'conflict_action' => 'move',
        ])->assertCreated()->assertJsonPath('summary.moved_count', 1);

        $this->assertSame('Rescheduled', $session->refresh()->status);
        $this->assertSame('Fixed event conflict', $session->reschedule_reason);
    }

    public function test_work_that_cannot_fit_before_the_deadline_is_reported_not_deleted(): void
    {
        $user = $this->user();
        // exam tomorrow+2, no final revision days -> only a couple of days to move into
        $exam = $this->makeExam($user, ['exam_date' => '2026-12-09', 'final_revision_days' => 0]);
        $session = $this->study($exam, '19:00', '20:00');
        // fill the whole awake window of both usable days with fixed events
        foreach (['2026-12-08', '2026-12-07'] as $d) {
            $this->postJson('/api/calendar/events', ['title' => 'Job', 'event_type' => 'job', 'start_at' => "$d 04:00", 'end_at' => "$d 23:59", 'conflict_action' => 'keep'])->assertCreated();
        }

        $this->lecture(self::DAY, '19:00', '21:00', ['conflict_action' => 'move'])
            ->assertCreated()->assertJsonPath('summary.unresolved.0.title', 'SQL study')
            ->assertJsonStructure(['summary' => ['unresolved' => [['remaining_work_minutes', 'available_minutes', 'required_additional_minutes_per_day', 'affected']]]]);

        $this->assertSame('Pending', $session->refresh()->status);   // still there, never silently deleted
        $this->assertSame(1, StudySession::count());
    }

    // ------------------------------------------------------------------ adding and moving work

    public function test_new_task_without_a_time_uses_a_free_slot(): void
    {
        $this->user();
        $this->lecture(self::DAY, '04:00', '20:00')->assertCreated();

        $res = $this->postJson('/api/calendar/events', [
            'title' => 'Read chapter 4', 'event_type' => 'study', 'estimated_minutes' => 60, 'start_at' => self::DAY.' 00:00', 'priority' => 'High',
        ])->assertCreated()->assertJsonPath('auto_scheduled', true);

        $start = $res->json('event.start_time');
        $this->assertTrue($res->json('event.date') > self::DAY || $this->min($start) >= 20 * 60 + 15);
        $this->assertSame('flexible', $res->json('event.kind'));
    }

    public function test_manual_task_over_occupied_time_is_rejected_with_suggestions(): void
    {
        $this->user();
        $this->lecture()->assertCreated();

        $res = $this->postJson('/api/calendar/events', [
            'title' => 'Project report', 'event_type' => 'project_work', 'start_at' => self::DAY.' 19:30', 'end_at' => self::DAY.' 20:30',
        ])->assertStatus(422)->assertJsonPath('code', 'slot_occupied')
            ->assertJsonPath('message', 'This time is already occupied by another event. Choose another time or let the system find the next available slot.');

        $this->assertNotEmpty($res->json('suggestions'));
        foreach ($res->json('suggestions') as $s) {
            $this->assertFalse($s['date'] === self::DAY && $this->min($s['start_time']) < 21 * 60 && $this->min($s['end_time']) > 19 * 60);
        }
        $this->assertSame(1, CalendarEvent::count());
    }

    public function test_dragging_work_into_sleep_or_over_a_lecture_is_rejected(): void
    {
        $user = $this->user();
        $session = $this->study($this->makeExam($user), '09:00', '10:00');
        $this->lecture()->assertCreated();

        $this->postJson("/api/study-sessions/{$session->id}/reschedule", ['scheduled_date' => self::DAY, 'start_time' => '01:00', 'end_time' => '02:00'])
            ->assertStatus(422)->assertJsonPath('code', 'sleep_time');
        $this->postJson("/api/study-sessions/{$session->id}/reschedule", ['scheduled_date' => self::DAY, 'start_time' => '19:30', 'end_time' => '20:30'])
            ->assertStatus(422)->assertJsonPath('code', 'slot_occupied')->assertJsonStructure(['suggestions']);

        $this->assertSame('Pending', $session->refresh()->status);
        $this->assertSame('09:00', substr($session->start_time, 0, 5));
    }

    public function test_moving_work_past_the_deadline_is_rejected(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['exam_date' => '2026-12-20', 'final_revision_days' => 3]);
        $session = $this->study($exam, '09:00', '10:00');

        // inside the protected final revision period
        $this->postJson("/api/study-sessions/{$session->id}/reschedule", ['scheduled_date' => '2026-12-18', 'start_time' => '09:00', 'end_time' => '10:00'])
            ->assertStatus(422)->assertJsonValidationErrors('scheduled_date');
        $this->postJson("/api/study-sessions/{$session->id}/reschedule", ['scheduled_date' => '2026-12-21', 'start_time' => '09:00', 'end_time' => '10:00'])
            ->assertStatus(422)->assertJsonValidationErrors('scheduled_date');
    }

    public function test_project_sessions_can_be_rescheduled_with_history(): void
    {
        $user = $this->user();
        $project = $this->makeProject($user);
        $task = $this->makeTask($project);
        $session = $this->makeProjectSession($project, $task, ['scheduled_date' => self::DAY, 'start_time' => '09:00:00', 'end_time' => '10:00:00']);

        $res = $this->postJson("/api/project-sessions/{$session->id}/reschedule", ['scheduled_date' => '2026-12-09', 'start_time' => '14:00', 'end_time' => '15:00'])->assertOk();
        $res->assertJsonPath('session.scheduled_date', '2026-12-09')->assertJsonPath('session.reschedule_reason', 'User rescheduled');

        $this->assertSame('Rescheduled', $session->refresh()->status);
        $this->assertSame($session->id, $res->json('session.rescheduled_from_id'));
    }

    public function test_locked_work_needs_confirmation_to_move(): void
    {
        $user = $this->user();
        $session = $this->study($this->makeExam($user), '09:00', '10:00');

        $this->postJson("/api/study-sessions/{$session->id}/lock")->assertOk()->assertJsonPath('session.is_locked', true);
        $payload = ['scheduled_date' => '2026-12-09', 'start_time' => '14:00', 'end_time' => '15:00'];
        $this->postJson("/api/study-sessions/{$session->id}/reschedule", $payload)->assertStatus(409)->assertJsonPath('code', 'locked_confirmation_required');
        $this->postJson("/api/study-sessions/{$session->id}/reschedule", $payload + ['confirm_locked' => true])->assertOk();
    }

    public function test_miss_can_redistribute_the_work(): void
    {
        $user = $this->user();
        $session = $this->study($this->makeExam($user), '09:00', '10:00');

        $res = $this->postJson("/api/study-sessions/{$session->id}/miss", ['redistribute' => true])->assertOk();
        $res->assertJsonPath('session.status', 'Pending')->assertJsonPath('redistribution.status', 'moved');

        $this->assertSame('Rescheduled', $session->refresh()->status);
        $this->assertSame('Missed task', $session->reschedule_reason);
        $new = StudySession::where('rescheduled_from_id', $session->id)->first();
        $this->assertTrue(Carbon::parse($new->scheduled_date->toDateString().' '.$new->start_time)->gte(Carbon::now()));
    }

    // ------------------------------------------------------------------ workload + rebalance

    public function test_daily_workload_is_calculated_correctly(): void
    {
        $user = $this->user(['daily_max_work_hours' => 4]);
        $exam = $this->makeExam($user);
        $this->study($exam, '08:00', '10:00');                       // 120 planned
        $this->lecture(self::DAY, '14:00', '16:00')->assertCreated();    // 120 fixed

        $day = app(DailyWorkloadService::class)->forDay($user, self::DAY);
        $this->assertSame(1200, $day['daily_available_minutes']);
        $this->assertSame(120, $day['daily_fixed_event_minutes']);
        $this->assertSame(120, $day['daily_planned_minutes']);
        $this->assertSame(960, $day['daily_free_minutes']);
        $this->assertSame(240 - 0, min(240, $day['capacity_minutes']) );
        $this->assertSame($day['capacity_minutes'] - 120, $day['daily_remaining_capacity']);
        $this->assertSame('Balanced', $day['daily_status']);   // 120 / 210 = 57%

        $api = $this->getJson('/api/calendar/daily-workload?date='.self::DAY)->assertOk();
        $api->assertJsonPath('days.0.daily_planned_minutes', 120)->assertJsonPath('days.0.daily_status', 'Balanced');
    }

    public function test_daily_status_thresholds(): void
    {
        $user = $this->user(['daily_max_work_hours' => 10]);   // capacity 600
        $exam = $this->makeExam($user);
        $svc = app(DailyWorkloadService::class);
        $make = fn (string $d, int $min) => $this->makeSession($exam, $this->makeLesson($exam), [
            'scheduled_date' => $d, 'start_time' => '08:00:00', 'end_time' => '08:00:00', 'estimated_minutes' => $min,
        ]);

        foreach ([['2026-12-10', 420, 'Balanced'], ['2026-12-11', 480, 'Almost full'], ['2026-12-12', 600, 'Full'], ['2026-12-13', 660, 'Overloaded']] as [$d, $min, $status]) {
            CalendarEvent::create(['user_id' => $user->id, 'event_type' => 'study', 'title' => 'x', 'status' => 'Pending', 'priority' => 'Low',
                'start_at' => "$d 08:00", 'end_at' => Carbon::parse("$d 08:00")->addMinutes($min)->format('Y-m-d H:i')]);
            // the events above end before midnight, so each day is a single block of $min minutes
            $this->assertSame($status, $svc->forDay($user, $d)['daily_status'], "$min minutes");
        }
    }

    public function test_overloaded_days_are_rebalanced_lowest_priority_first(): void
    {
        $user = $this->user(['daily_max_work_hours' => 2]);
        $exam = $this->makeExam($user);
        $mk = fn (string $title, string $prio, string $start, string $end) => $this->makeSession($exam, $this->makeLesson($exam, ['title' => $title, 'priority' => $prio]), [
            'scheduled_date' => self::DAY, 'start_time' => "$start:00", 'end_time' => "$end:00", 'estimated_minutes' => 60, 'title' => $title,
        ]);
        $high = $mk('High topic', 'High', '08:00', '09:00');
        $med = $mk('Medium topic', 'Medium', '10:00', '11:00');
        $low = $mk('Low topic', 'Low', '12:00', '13:00');

        $res = $this->postJson('/api/calendar/rebalance')->assertOk();
        $res->assertJsonPath('summary.moved_count', 1)
            ->assertJsonPath('summary.notice', 'This day is overloaded. Flexible work has been moved to the next available slots.');

        $this->assertSame('Pending', $high->refresh()->status);
        $this->assertSame('Pending', $med->refresh()->status);
        $this->assertSame('Rescheduled', $low->refresh()->status);
        $this->assertSame('Overloaded day', $low->reschedule_reason);
        $new = StudySession::where('rescheduled_from_id', $low->id)->first();
        $this->assertTrue($new->scheduled_date->toDateString() > self::DAY);
    }

    // ------------------------------------------------------------------ generated timetable

    public function test_generated_work_is_spread_over_days_without_overlaps(): void
    {
        $user = $this->user(['daily_max_work_hours' => 8]);
        $exam = $this->makeExam($user, ['daily_max_study_hours' => 4, 'exam_date' => '2026-12-30', 'study_start_date' => self::TODAY, 'final_revision_days' => 3]);
        foreach (['Mechanics', 'Optics', 'Waves', 'Heat'] as $t) {
            $this->makeLesson($exam, ['title' => $t, 'estimated_minutes' => 300]);
        }
        $project = $this->makeProject($user, ['start_date' => self::TODAY, 'deadline' => '2026-12-28', 'daily_target_hours' => 3, 'final_review_days' => 2]);
        foreach (['API', 'UI', 'Docs'] as $t) {
            $this->makeTask($project, ['title' => $t, 'estimated_minutes' => 300]);
        }

        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();
        $this->postJson("/api/projects/{$project->id}/generate-plan")->assertOk();

        $slots = $this->allSlots($user);
        $this->assertGreaterThan(5, count(array_unique(array_column($slots, 0))), 'work is spread across several days');

        $byDay = [];
        foreach ($slots as $r) {
            $byDay[$r[0]][] = $r;
        }
        foreach ($byDay as $date => $rows) {
            usort($rows, fn ($a, $b) => $a[1] <=> $b[1]);
            $total = 0;
            foreach ($rows as $i => [$d, $s, $e]) {
                $this->assertGreaterThanOrEqual(240, $s);
                $this->assertLessThanOrEqual(1440, $e);
                $total += $e - $s;
                if ($i > 0) {
                    $this->assertGreaterThanOrEqual($rows[$i - 1][2], $s, "overlap on $date");
                }
            }
            $this->assertLessThanOrEqual(480, $total, "daily maximum respected on $date");
        }
    }

    public function test_final_revision_and_final_review_days_stay_protected_after_moves(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['exam_date' => '2026-12-14', 'final_revision_days' => 3, 'study_start_date' => self::TODAY]);
        $project = $this->makeProject($user, ['start_date' => self::TODAY, 'deadline' => '2026-12-14', 'final_review_days' => 2]);
        $this->makeLesson($exam, ['estimated_minutes' => 200]);
        $this->makeTask($project, ['estimated_minutes' => 200]);
        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();
        $this->postJson("/api/projects/{$project->id}/generate-plan")->assertOk();

        // a long job every normal day forces the pending work as far forward as it can go
        $this->postJson('/api/calendar/events', ['title' => 'Job', 'event_type' => 'job', 'start_at' => self::DAY.' 04:00', 'end_at' => self::DAY.' 23:00', 'conflict_action' => 'move'])->assertCreated();
        $this->postJson('/api/calendar/rebalance')->assertOk();

        $this->assertSame(0, StudySession::whereIn('type', ['Study', 'Revision', 'Past Paper'])->where('status', 'Pending')
            ->whereDate('scheduled_date', '>=', '2026-12-11')->count(), 'normal study never enters final revision days');
        $this->assertSame(0, ProjectSession::where('type', 'Work')->where('status', 'Pending')
            ->whereDate('scheduled_date', '>=', '2026-12-13')->count(), 'project work never enters final review days');
        $this->assertSame(0, StudySession::where('status', 'Pending')->whereDate('scheduled_date', '>=', '2026-12-14')->count());
    }

    // ------------------------------------------------------------------ strict sleep rule (00:00-04:00)

    public function test_work_can_use_the_whole_awake_day_up_to_midnight(): void
    {
        $user = $this->user();
        $session = $this->study($this->makeExam($user), '09:00', '10:00');

        // 23:00-24:00 is allowed (the work day ends at 00:00) ...
        $res = $this->postJson("/api/study-sessions/{$session->id}/reschedule", ['scheduled_date' => '2026-12-09', 'start_time' => '23:00', 'end_time' => '24:00'])->assertOk();
        $new = StudySession::find($res->json('session.id'));
        $this->assertSame('00:00:00', $new->end_time);

        // ... and the stored midnight end still occupies the evening: nothing else fits inside it
        $busy = app(FreeSlotFinderService::class)->busyItems($user, '2026-12-09');
        $this->assertSame([1380, 1440], [$busy[0]['start'], $busy[0]['end']]);
        $this->getJson('/api/calendar?start=2026-12-09&end=2026-12-09')->assertOk()
            ->assertJsonPath('events.0.start_time', '23:00')->assertJsonPath('events.0.end_time', '00:00')->assertJsonPath('events.0.minutes', 60);
    }

    public function test_work_that_runs_into_sleep_time_is_rejected(): void
    {
        $user = $this->user();
        $session = $this->study($this->makeExam($user), '09:00', '10:00');

        // ends after midnight -> not even a valid time
        $this->postJson("/api/study-sessions/{$session->id}/reschedule", ['scheduled_date' => '2026-12-09', 'start_time' => '23:30', 'end_time' => '00:30'])
            ->assertStatus(422)->assertJsonValidationErrors('end_time');
        // starts before 04:00 / spans the end of sleep
        foreach ([['00:00', '01:00'], ['03:30', '04:30'], ['02:00', '03:00']] as [$s, $e]) {
            $this->postJson("/api/study-sessions/{$session->id}/reschedule", ['scheduled_date' => '2026-12-09', 'start_time' => $s, 'end_time' => $e])
                ->assertStatus(422)->assertJsonPath('code', 'sleep_time');
        }
        // 04:00 sharp is the first allowed minute
        $this->postJson("/api/study-sessions/{$session->id}/reschedule", ['scheduled_date' => '2026-12-09', 'start_time' => '04:00', 'end_time' => '05:00'])->assertOk();
    }

    public function test_manual_work_cannot_be_created_or_moved_into_sleep_even_when_fixed(): void
    {
        $this->user();

        foreach ([false, true] as $fixed) {
            $this->postJson('/api/calendar/events', [
                'title' => 'Night work', 'event_type' => 'project_work', 'is_fixed' => $fixed,
                'start_at' => self::DAY.' 03:00', 'end_at' => self::DAY.' 04:30', 'conflict_action' => 'move',
            ])->assertStatus(422)->assertJsonPath('code', 'sleep_time');
        }
        $this->assertSame(0, CalendarEvent::count());

        // a fixed work event already saved in the day cannot be dragged into sleep either
        $id = $this->postJson('/api/calendar/events', [
            'title' => 'Workshop prep', 'event_type' => 'revision', 'is_fixed' => true,
            'start_at' => self::DAY.' 10:00', 'end_at' => self::DAY.' 11:00', 'conflict_action' => 'move',
        ])->assertCreated()->json('event.source_id');
        $this->putJson("/api/calendar/events/$id", ['start_at' => self::DAY.' 01:00', 'end_at' => self::DAY.' 02:00', 'confirmed' => true])
            ->assertStatus(422)->assertJsonPath('code', 'sleep_time');
        $this->assertSame('10:00', CalendarEvent::find($id)->start_at->format('H:i'));
    }

    public function test_postponed_work_never_lands_in_sleep_even_when_the_day_is_full(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user);
        $session = $this->study($exam, '19:00', '20:00');
        // 04:00-24:00 is taken by a fixed job on the day itself, so the only room is on later days
        $this->postJson('/api/calendar/events', ['title' => 'Job', 'event_type' => 'job', 'start_at' => self::DAY.' 04:00', 'end_at' => self::DAY.' 23:59', 'conflict_action' => 'move'])->assertCreated();

        $new = StudySession::where('rescheduled_from_id', $session->id)->firstOrFail();
        $this->assertTrue($new->scheduled_date->toDateString() > self::DAY);
        $this->assertGreaterThanOrEqual(240, $this->min($new->start_time));
        $this->assertLessThanOrEqual(1440, \App\Support\TimeUtil::endMinutes($new->end_time, $this->min($new->start_time)));
    }

    public function test_every_generated_session_stays_between_0400_and_midnight_on_a_crowded_plan(): void
    {
        $user = $this->user(['daily_max_work_hours' => 16]);
        $exam = $this->makeExam($user, ['daily_max_study_hours' => 12, 'exam_date' => '2026-12-12', 'study_start_date' => self::TODAY, 'final_revision_days' => 2]);
        foreach (range(1, 6) as $i) {
            $this->makeLesson($exam, ['title' => "Topic $i", 'estimated_minutes' => 240]);
        }
        $this->lecture(self::DAY, '12:00', '15:00')->assertCreated();
        $this->postJson("/api/exams/{$exam->id}/generate-study-plan")->assertOk();

        foreach ($this->allSlots($user) as [$date, $s, $e]) {
            $this->assertGreaterThanOrEqual(240, $s, "$date starts at or after 04:00");
            $this->assertLessThanOrEqual(1440, $e, "$date ends by midnight");
            $this->assertGreaterThan($s, $e);
        }
    }

    // ------------------------------------------------------------------ calendar + dashboard

    public function test_calendar_payload_has_sleep_blocks_and_distinguishes_fixed_from_flexible(): void
    {
        $user = $this->user();
        $session = $this->study($this->makeExam($user), '09:00', '10:00');
        $this->lecture()->assertCreated();

        $res = $this->getJson('/api/calendar?start='.self::DAY.'&end='.self::DAY)->assertOk();
        $res->assertJsonPath('sleep_blocks.0.start_time', '00:00')->assertJsonPath('sleep_blocks.0.end_time', '04:00');
        $events = collect($res->json('events'));
        $this->assertSame('fixed', $events->firstWhere('event_type', 'lecture')['kind']);
        $this->assertSame('flexible', $events->firstWhere('id', 'study-'.$session->id)['kind']);
        $this->assertSame('lecture', $events->firstWhere('event_type', 'lecture')['category']);

        $filtered = $this->getJson('/api/calendar?start='.self::DAY.'&end='.self::DAY.'&include_fixed_events=false')->json('events');
        $this->assertSame(['study_session'], array_values(array_unique(array_column($filtered, 'source'))));
    }

    public function test_upcoming_work_lists_pending_and_fixed_items_from_now(): void
    {
        $user = $this->user();
        $this->study($this->makeExam($user), '09:00', '10:00');
        $this->lecture()->assertCreated();

        $titles = array_column($this->getJson('/api/calendar/upcoming')->assertOk()->json('events'), 'title');
        $this->assertContains('SQL study', $titles);
        $this->assertContains('Database lecture', $titles);
    }

    public function test_no_demo_data_exists_for_a_new_user(): void
    {
        $this->user();

        $this->getJson('/api/calendar?start='.self::TODAY.'&end=2026-12-13')->assertOk()->assertJsonPath('events', []);
        $this->getJson('/api/calendar/upcoming')->assertOk()->assertJsonPath('events', []);
        $this->assertSame(0, CalendarEvent::count());
    }

    public function test_dashboard_now_reports_current_and_next_event(): void
    {
        $this->user();
        Carbon::setTestNow(self::DAY.' 19:30:00');
        $this->lecture(self::DAY, '19:00', '21:00')->assertCreated();
        $this->lecture(self::DAY, '22:00', '23:00', ['title' => 'Tutorial'])->assertCreated();

        $res = $this->getJson('/api/dashboard/now')->assertOk();
        $res->assertJsonStructure(['server_time', 'timezone', 'current_event', 'next_event', 'is_sleep_time', 'today_workload', 'today_items'])
            ->assertJsonPath('current_event.title', 'Database lecture')
            ->assertJsonPath('next_event.title', 'Tutorial')
            ->assertJsonPath('next_event.seconds_until_start', 2 * 3600 + 30 * 60)
            ->assertJsonPath('is_sleep_time', false)
            ->assertJsonPath('timezone', 'UTC');
    }

    public function test_dashboard_now_detects_sleep_time_in_the_users_timezone(): void
    {
        $this->user(['timezone' => 'Asia/Colombo']);
        Carbon::setTestNow('2026-12-07 20:00:00');   // 01:30 next day in Colombo

        $this->getJson('/api/dashboard/now')->assertOk()->assertJsonPath('is_sleep_time', true)->assertJsonPath('timezone', 'Asia/Colombo');

        Carbon::setTestNow('2026-12-07 03:00:00');   // 08:30 in Colombo
        $this->getJson('/api/dashboard/now')->assertOk()->assertJsonPath('is_sleep_time', false);
    }

    public function test_dashboard_and_calendar_only_show_the_users_own_data(): void
    {
        $other = $this->makeUser();
        CalendarEvent::create(['user_id' => $other->id, 'event_type' => 'lecture', 'title' => 'Secret', 'start_at' => self::DAY.' 10:00', 'end_at' => self::DAY.' 11:00', 'is_fixed' => true]);
        $this->user();

        $this->getJson('/api/calendar?start='.self::DAY.'&end='.self::DAY)->assertOk()->assertJsonPath('events', []);
        $event = CalendarEvent::first();
        $this->deleteJson("/api/calendar/events/{$event->id}")->assertForbidden();
        $this->postJson("/api/calendar/events/{$event->id}/lock")->assertForbidden();
    }

    public function test_user_settings_can_be_saved(): void
    {
        $this->user();

        $this->putJson('/api/user/settings', ['clock_format' => '12h', 'daily_max_work_hours' => 6, 'sleep_start' => '23:30', 'sleep_end' => '05:30'])
            ->assertOk()->assertJsonPath('user.clock_format', '12h')->assertJsonPath('user.sleep_start', '23:30');
        $this->putJson('/api/user/settings', ['sleep_start' => '01:00', 'sleep_end' => '02:00'])->assertStatus(422);
        $this->getJson('/api/user')->assertOk()->assertJsonPath('clock_format', '12h');
    }
}
