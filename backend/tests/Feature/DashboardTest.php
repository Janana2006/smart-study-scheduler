<?php

namespace Tests\Feature;

use App\Models\CalendarEvent;
use App\Models\ProjectSession;
use App\Models\StudySession;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\Concerns\MakesProjects;
use Tests\TestCase;

/** The read-only Dashboard: today, one overall progress figure, deadlines and missed work, all from real records. */
class DashboardTest extends TestCase
{
    use RefreshDatabase, MakesExams, MakesProjects;

    private const TODAY = '2026-12-07';   // a Monday, "now" is 12:00

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(self::TODAY.' 12:00:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function user(): User
    {
        $user = $this->makeUser();
        $user->update(['timezone' => 'UTC']);
        Sanctum::actingAs($user);

        return $user;
    }

    /** A work event (self study or manual task) written straight to the table, so it can be in the past. */
    private function event(User $user, string $date, string $start, string $end, array $extra = []): CalendarEvent
    {
        return CalendarEvent::create(array_merge([
            'user_id' => $user->id, 'event_type' => 'self_study', 'title' => 'Read', 'category' => 'Reading', 'status' => 'Pending', 'priority' => 'Medium',
            'source_type' => 'manual', 'start_at' => "$date $start", 'end_at' => "$date $end",
        ], $extra));
    }

    private function progress(): array
    {
        return $this->getJson('/api/dashboard/progress')->assertOk()->json('overall_progress');
    }

    // ------------------------------------------------------------------ access

    public function test_it_needs_a_signed_in_user(): void
    {
        foreach (['', '/today', '/progress', '/deadlines', '/missed'] as $path) {
            $this->getJson('/api/dashboard'.$path)->assertUnauthorized();
        }
    }

    public function test_the_dashboard_has_every_section(): void
    {
        $user = $this->user();

        $this->getJson('/api/dashboard')->assertOk()
            ->assertJsonPath('user.id', $user->id)->assertJsonPath('user.name', $user->name)
            ->assertJsonPath('today.date', self::TODAY)->assertJsonPath('today.timezone', 'UTC')
            ->assertJsonStructure([
                'today' => ['planned_minutes', 'completed_minutes', 'remaining_minutes', 'completed_tasks', 'total_tasks', 'daily_capacity_minutes', 'capacity_used_percentage', 'workload_status'],
                'overall_progress' => ['completed_tasks', 'total_tasks', 'remaining_tasks', 'completed_minutes', 'total_planned_minutes', 'remaining_minutes', 'percentage', 'status'],
                'today_timetable', 'focus_items', 'upcoming_deadlines', 'missed_items',
            ]);
    }

    public function test_with_no_work_everything_is_zero_and_empty(): void
    {
        $this->user();

        $res = $this->getJson('/api/dashboard')->assertOk()
            ->assertJsonPath('overall_progress.status', 'No work planned')
            ->assertJsonPath('overall_progress.total_tasks', 0)->assertJsonPath('overall_progress.remaining_tasks', 0)
            ->assertJsonPath('overall_progress.total_planned_minutes', 0)->assertJsonPath('overall_progress.remaining_minutes', 0)
            ->assertJsonPath('today.workload_status', 'Free')->assertJsonPath('today.total_tasks', 0)
            ->assertJsonPath('today_timetable', [])->assertJsonPath('focus_items', [])->assertJsonPath('upcoming_deadlines', [])->assertJsonPath('missed_items', []);
        $this->assertEquals(0, $res->json('overall_progress.percentage'));
    }

    public function test_it_only_shows_the_signed_in_users_data(): void
    {
        $other = $this->makeUser();
        $other->update(['timezone' => 'UTC']);
        $exam = $this->makeExam($other, ['exam_date' => '2026-12-09', 'study_start_date' => '2026-12-01']);
        $this->makeSession($exam, $this->makeLesson($exam), ['scheduled_date' => self::TODAY, 'status' => 'Completed']);
        $this->event($other, self::TODAY, '09:00', '10:00', ['status' => 'Completed']);

        $this->user();

        $res = $this->getJson('/api/dashboard')->assertOk()->assertJsonPath('overall_progress.total_tasks', 0)->assertJsonPath('today.total_tasks', 0);
        $this->assertSame([], $res->json('upcoming_deadlines'));
        $this->assertSame([], $res->json('today_timetable'));
    }

    // ------------------------------------------------------------------ overall progress

    public function test_overall_progress_adds_up_exam_project_self_study_and_manual_work(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['exam_date' => '2027-01-30', 'study_start_date' => '2026-12-01']);
        $lesson = $this->makeLesson($exam);
        $this->makeSession($exam, $lesson, ['scheduled_date' => '2026-12-09', 'status' => 'Completed']);                       // exam, 60 done
        $this->makeSession($exam, $lesson, ['scheduled_date' => '2026-12-10']);                                                // exam, 60 to do
        $this->makeSession($exam, $lesson, ['scheduled_date' => '2026-12-11', 'status' => 'Rescheduled']);                      // history: not counted
        $project = $this->makeProject($user, ['deadline' => '2027-01-30']);
        $this->makeProjectSession($project, $this->makeTask($project), ['scheduled_date' => '2026-12-09', 'estimated_minutes' => 30, 'start_time' => '09:00:00', 'end_time' => '09:30:00', 'status' => 'Completed']);
        $this->event($user, '2026-12-10', '15:00', '16:00');                                                                   // self study, 60 to do
        $this->event($user, '2026-12-09', '15:00', '15:45', ['event_type' => 'study', 'status' => 'Completed']);               // manual task, 45 done
        $this->event($user, '2026-12-09', '08:00', '09:00', ['event_type' => 'lecture', 'is_fixed' => true]);                  // a lecture is not a task

        $p = $this->progress();

        $this->assertSame(5, $p['total_tasks']);
        $this->assertSame(3, $p['completed_tasks']);
        $this->assertSame(2, $p['remaining_tasks']);
        $this->assertSame(255, $p['total_planned_minutes']);
        $this->assertSame(135, $p['completed_minutes']);
        $this->assertSame(120, $p['remaining_minutes']);
        $this->assertEqualsWithDelta(52.94, $p['percentage'], 0.01);
        $this->assertSame('In progress', $p['status']);                                                                         // nothing is due yet
    }

    public function test_the_percentage_and_the_remaining_values_stay_in_range(): void
    {
        $user = $this->user();
        $this->event($user, '2026-12-09', '09:00', '10:00', ['status' => 'Completed']);

        $p = $this->progress();

        $this->assertEquals(100, $p['percentage']);
        $this->assertSame(0, $p['remaining_tasks']);
        $this->assertSame(0, $p['remaining_minutes']);
        $this->assertSame('Completed', $p['status']);
    }

    public function test_status_not_started_in_progress_and_completed(): void
    {
        $user = $this->user();
        $a = $this->event($user, '2026-12-09', '09:00', '10:00');
        $b = $this->event($user, '2026-12-10', '09:00', '10:00');

        $this->assertSame('Not started', $this->progress()['status']);

        $a->update(['status' => 'Completed']);
        $this->assertSame('In progress', $this->progress()['status']);

        $b->update(['status' => 'Completed']);
        $this->assertSame('Completed', $this->progress()['status']);
    }

    public function test_status_on_track_needs_attention_and_behind(): void
    {
        $user = $this->user();

        // on track: what was due by now (08:00-09:00) is done, the rest is still to come
        $this->event($user, self::TODAY, '08:00', '09:00', ['status' => 'Completed']);
        $this->event($user, '2026-12-09', '08:00', '09:00');
        $p = $this->progress();
        $this->assertSame('On track', $p['status']);
        $this->assertEquals(50, $p['percentage']);
        $this->assertEquals(50, $p['expected_percentage']);

        // needs attention: a little behind (7.5 points)
        CalendarEvent::query()->delete();
        $this->event($user, self::TODAY, '08:00', '09:25', ['status' => 'Completed']);   // 85 done
        $this->event($user, self::TODAY, '09:30', '09:45');                               // 15 due, not done
        $this->event($user, '2026-12-09', '08:00', '09:40');                              // 100 to come
        $this->assertSame('Needs attention', $this->progress()['status']);

        // behind: most of what was due is not done
        CalendarEvent::query()->delete();
        $this->event($user, self::TODAY, '06:00', '07:00', ['status' => 'Completed']);
        foreach (['07:00', '08:00', '09:00', '10:00'] as $start) {
            $this->event($user, self::TODAY, $start, sprintf('%02d:00', (int) $start + 1));
        }
        $p = $this->progress();
        $this->assertSame('Behind', $p['status']);
        $this->assertEquals(20, $p['percentage']);
    }

    public function test_a_close_deadline_with_progress_below_expected_needs_attention(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['exam_date' => '2026-12-09', 'study_start_date' => '2026-12-01']);   // in 2 days
        $this->event($user, self::TODAY, '06:00', '06:55', ['status' => 'Completed']);                        // 55 of the 60 due is done (diff -2.7)
        $this->event($user, self::TODAY, '07:00', '07:05');
        $this->event($user, '2026-12-08', '08:00', '08:00', ['end_at' => '2026-12-08 09:00:00']);

        $this->assertSame('Needs attention', $this->progress()['status']);
        $this->assertNotNull($exam->id);
    }

    // ------------------------------------------------------------------ progress follows every change

    public function test_completing_and_uncompleting_changes_the_progress_and_today(): void
    {
        $user = $this->user();
        $event = $this->event($user, self::TODAY, '15:00', '16:00');
        $this->event($user, '2026-12-10', '09:00', '10:00');

        $before = $this->progress();
        $this->assertSame([0, 2, 2, 0, 120], [$before['completed_tasks'], $before['total_tasks'], $before['remaining_tasks'], $before['completed_minutes'], $before['total_planned_minutes']]);

        $this->postJson("/api/timetable/event-{$event->id}/complete")->assertOk();
        $after = $this->progress();
        $this->assertSame([1, 2, 1, 60, 60], [$after['completed_tasks'], $after['total_tasks'], $after['remaining_tasks'], $after['completed_minutes'], $after['remaining_minutes']]);
        $this->assertEquals(50, $after['percentage']);
        $today = $this->getJson('/api/dashboard/today')->assertOk()->json('today');
        $this->assertSame([1, 1, 60, 60, 0], [$today['completed_tasks'], $today['total_tasks'], $today['planned_minutes'], $today['completed_minutes'], $today['remaining_minutes']]);

        $this->postJson("/api/timetable/event-{$event->id}/uncomplete")->assertOk();
        $this->assertSame(0, $this->progress()['completed_tasks']);
        $this->assertSame(0, $this->getJson('/api/dashboard/today')->json('today.completed_tasks'));

        // completing it from the Self Study page, or an exam session from the Timetable, counts the same way
        $this->postJson("/api/self-study/{$event->id}/complete")->assertOk();
        $this->assertSame(1, $this->progress()['completed_tasks']);
    }

    public function test_exam_and_project_sessions_completed_in_the_timetable_update_the_one_figure(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['exam_date' => '2027-01-30', 'study_start_date' => '2026-12-01']);
        $lesson = $this->makeLesson($exam, ['estimated_minutes' => 120]);
        $study = $this->makeSession($exam, $lesson, ['scheduled_date' => '2026-12-09']);
        $project = $this->makeProject($user, ['deadline' => '2027-01-30']);
        $work = $this->makeProjectSession($project, $this->makeTask($project), ['scheduled_date' => '2026-12-09', 'start_time' => '11:00:00', 'end_time' => '12:00:00']);

        $this->postJson("/api/timetable/study-{$study->id}/complete")->assertOk();
        $this->postJson("/api/timetable/project-{$work->id}/complete")->assertOk();

        $p = $this->progress();
        $this->assertSame([2, 2, 120, 120], [$p['completed_tasks'], $p['total_tasks'], $p['completed_minutes'], $p['total_planned_minutes']]);
        $this->assertSame('Completed', $p['status']);

        $this->postJson("/api/timetable/study-{$study->id}/uncomplete")->assertOk();
        $p = $this->progress();
        $this->assertSame([1, 60, 60], [$p['completed_tasks'], $p['completed_minutes'], $p['remaining_minutes']]);
    }

    public function test_adding_deleting_and_rescheduling_work_changes_the_totals(): void
    {
        $this->user();
        $this->assertSame(0, $this->progress()['total_tasks']);

        $id = $this->postJson('/api/timetable/manual', ['title' => 'Practice', 'date' => '2026-12-09', 'start_time' => '15:00', 'end_time' => '16:00'])->assertCreated()->json('entry.source_id');
        $this->assertSame([1, 60], [$this->progress()['total_tasks'], $this->progress()['total_planned_minutes']]);

        // rescheduling keeps the old row as history, so the task is not counted twice
        $this->postJson("/api/timetable/event-$id/reschedule", ['scheduled_date' => '2026-12-10', 'start_time' => '17:00', 'end_time' => '18:30'])->assertOk();
        $p = $this->progress();
        $this->assertSame([1, 90], [$p['total_tasks'], $p['total_planned_minutes']]);

        $newId = CalendarEvent::where('status', 'Pending')->value('id');
        $this->deleteJson("/api/calendar/events/$newId")->assertOk();
        $this->assertSame(0, $this->progress()['total_tasks']);
    }

    public function test_a_missed_task_stays_in_the_total_and_shows_as_missed_work(): void
    {
        $user = $this->user();
        $event = $this->event($user, self::TODAY, '08:00', '09:00');

        $this->postJson("/api/timetable/event-{$event->id}/miss")->assertOk();

        $p = $this->progress();
        $this->assertSame([0, 1, 1], [$p['completed_tasks'], $p['total_tasks'], $p['remaining_tasks']]);
        $this->getJson('/api/dashboard/missed')->assertOk()->assertJsonCount(1, 'missed_items')->assertJsonPath('missed_items.0.status', 'Missed');
    }

    // ------------------------------------------------------------------ today

    public function test_today_summary_counts_the_days_work_only(): void
    {
        $user = $this->user();
        $this->event($user, self::TODAY, '08:00', '09:00', ['status' => 'Completed']);                                          // 60 done
        $this->event($user, self::TODAY, '14:00', '16:00');                                                                     // 120 to do
        $this->event($user, self::TODAY, '17:00', '18:00', ['status' => 'Missed']);                                            // 60 missed: planned, not done
        $this->event($user, self::TODAY, '10:00', '12:00', ['event_type' => 'lecture', 'is_fixed' => true]);                  // a lecture is not work
        $this->event($user, self::TODAY, '19:00', '20:00', ['status' => 'Rescheduled']);                                       // history

        $today = $this->getJson('/api/dashboard/today')->assertOk()->json('today');

        $this->assertSame(240, $today['planned_minutes']);
        $this->assertSame(60, $today['completed_minutes']);
        $this->assertSame(180, $today['remaining_minutes']);
        $this->assertSame(1, $today['completed_tasks']);
        $this->assertSame(3, $today['total_tasks']);
        $this->assertGreaterThan(0, $today['daily_capacity_minutes']);
        $this->assertEqualsWithDelta(round(240 / $today['daily_capacity_minutes'] * 100, 1), $today['capacity_used_percentage'], 0.05);
        $this->assertContains($today['workload_status'], ['Free', 'Balanced', 'Almost full', 'Full', 'Overloaded']);
    }

    public function test_the_workload_status_follows_the_capacity_used(): void
    {
        $user = $this->user();
        $capacity = $this->getJson('/api/dashboard/today')->json('today.daily_capacity_minutes');
        $this->assertSame('Free', $this->getJson('/api/dashboard/today')->json('today.workload_status'));

        $this->event($user, self::TODAY, '13:00', '14:00');
        $this->assertSame('Balanced', $this->getJson('/api/dashboard/today')->json('today.workload_status'));

        CalendarEvent::query()->delete();
        $this->event($user, self::TODAY, '13:00', '14:00', ['end_at' => Carbon::parse(self::TODAY.' 13:00')->addMinutes((int) ceil($capacity * 1.2))->format('Y-m-d H:i:s')]);
        $this->assertSame('Overloaded', $this->getJson('/api/dashboard/today')->json('today.workload_status'));
    }

    public function test_the_timetable_lists_the_days_real_items_with_their_details(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['exam_date' => '2027-01-30', 'study_start_date' => '2026-12-01']);
        $this->makeSession($exam, $this->makeLesson($exam), ['scheduled_date' => self::TODAY, 'start_time' => '13:00:00', 'end_time' => '14:00:00', 'title' => 'Database normalization']);
        $this->event($user, self::TODAY, '15:00', '16:00', ['event_type' => 'lecture', 'is_fixed' => true, 'title' => 'Database lecture']);
        $this->event($user, self::TODAY, '08:00', '09:00', ['title' => 'SQL joins revision', 'status' => 'Completed']);
        $this->event($user, self::TODAY, '10:00', '11:00', ['title' => 'Missed reading', 'status' => 'Missed']);
        $this->event($user, '2026-12-08', '09:00', '10:00', ['title' => 'Tomorrow']);

        $rows = $this->getJson('/api/dashboard')->assertOk()->json('today_timetable');

        $this->assertSame(['SQL joins revision', 'Missed reading', 'Database normalization', 'Database lecture'], array_column($rows, 'title'));
        $first = $rows[2];
        foreach (['start_time', 'end_time', 'minutes', 'title', 'event_type', 'category', 'origin', 'priority', 'status', 'related_name'] as $key) {
            $this->assertArrayHasKey($key, $first);
        }
        $this->assertSame(['13:00', '14:00', 60, 'AUTO', 'Pending'], [$first['start_time'], $first['end_time'], $first['minutes'], $first['origin'], $first['status']]);
        $this->assertSame('FIXED', $rows[3]['origin']);
        $this->assertSame(['MANUAL', 'Completed'], [$rows[0]['origin'], $rows[0]['status']]);
        $this->assertSame('Missed', $rows[1]['status']);
    }

    public function test_sleep_is_never_shown_and_never_a_record(): void
    {
        $user = $this->user();
        $this->event($user, self::TODAY, '00:00', '04:00', ['event_type' => 'unavailable', 'title' => 'Sleep', 'is_fixed' => true, 'category' => null]);
        $this->event($user, self::TODAY, '15:00', '16:00', ['title' => 'Real work']);

        $res = $this->getJson('/api/dashboard')->assertOk();

        $this->assertSame(['Real work'], array_column($res->json('today_timetable'), 'title'));
        $this->assertStringNotContainsStringIgnoringCase('sleep', json_encode($res->json('today_timetable')));
        $this->assertStringNotContainsString('00:00', json_encode(array_column($res->json('today_timetable'), 'start_time')));
        $this->assertSame(1, CalendarEvent::where('title', 'Sleep')->count());                  // the dashboard never creates a sleep record
    }

    public function test_nothing_can_be_scheduled_between_midnight_and_four(): void
    {
        $this->user();

        $this->postJson('/api/timetable/manual', ['title' => 'Night work', 'date' => '2026-12-09', 'start_time' => '01:00', 'end_time' => '02:00'])
            ->assertStatus(422)->assertJsonPath('code', 'sleep_time');
        $this->postJson('/api/self-study', ['title' => 'Night study', 'date' => '2026-12-09', 'start_time' => '03:00', 'end_time' => '04:00', 'estimated_minutes' => 60])
            ->assertStatus(422)->assertJsonPath('code', 'sleep_time');
        $this->assertSame(0, CalendarEvent::count());

        // generated plans keep out of it too
        $plan = $this->postJson('/api/self-study/plans', ['name' => 'Master Java', 'end_date' => '2026-12-12', 'daily_hours' => 3])->assertCreated()->json('plan.id');
        $this->postJson("/api/self-study/plans/$plan/lessons", ['title' => 'Basics', 'estimated_minutes' => 400])->assertCreated();
        foreach (CalendarEvent::all() as $e) {
            $this->assertGreaterThanOrEqual('04:00', $e->start_at->format('H:i'));
            $this->assertGreaterThan('00:00', $e->end_at->format('H:i'));
        }
        foreach ($this->getJson('/api/dashboard')->json('today_timetable') as $row) {
            $this->assertGreaterThanOrEqual('04:00', $row['start_time']);
        }
    }

    public function test_focus_items_are_the_unfinished_work_in_priority_order(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['exam_date' => '2027-01-20', 'study_start_date' => '2026-12-01']);
        $project = $this->makeProject($user, ['deadline' => '2026-12-20']);
        $this->makeSession($exam, $this->makeLesson($exam, ['priority' => 'Medium']), ['scheduled_date' => self::TODAY, 'start_time' => '13:00:00', 'end_time' => '14:00:00', 'title' => 'Medium exam']);
        $this->makeSession($exam, $this->makeLesson($exam, ['priority' => 'High', 'title' => 'Hard']), ['scheduled_date' => self::TODAY, 'start_time' => '15:00:00', 'end_time' => '16:00:00', 'title' => 'High exam']);
        $this->makeProjectSession($project, $this->makeTask($project, ['priority' => 'Medium']), ['scheduled_date' => self::TODAY, 'start_time' => '17:00:00', 'end_time' => '18:00:00', 'title' => 'Medium project']);
        $this->event($user, self::TODAY, '19:00', '20:00', ['title' => 'Low self study', 'priority' => 'Low']);
        $this->event($user, self::TODAY, '12:30', '13:00', ['event_type' => 'lecture', 'is_fixed' => true, 'title' => 'Lecture']);
        $this->event($user, self::TODAY, '08:00', '09:00', ['title' => 'Already done', 'status' => 'Completed']);

        $focus = $this->getJson('/api/dashboard')->assertOk()->json('focus_items');

        $this->assertSame(['High exam', 'Lecture', 'Medium project', 'Medium exam', 'Low self study'], array_column($focus, 'title'));   // project deadline is closer than the exam
        $this->assertNotContains('Already done', array_column($focus, 'title'));
        foreach (['title', 'category', 'start_time', 'end_time', 'minutes', 'priority', 'related_name', 'status', 'deadline', 'can_complete'] as $key) {
            $this->assertArrayHasKey($key, $focus[0]);
        }
        $this->assertSame('2026-12-20', collect($focus)->firstWhere('title', 'Medium project')['deadline']);
        $this->assertSame('2027-01-20', collect($focus)->firstWhere('title', 'Medium exam')['deadline']);
    }

    // ------------------------------------------------------------------ deadlines and missed work

    public function test_upcoming_deadlines_are_sorted_with_days_remaining_and_warnings(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['name' => 'Databases', 'exam_date' => '2026-12-09', 'study_start_date' => '2026-12-01']);
        $this->makeExam($user, ['name' => 'Past exam', 'exam_date' => '2026-12-01', 'study_start_date' => '2026-11-01']);
        $today = $this->makeProject($user, ['name' => 'Due today', 'deadline' => self::TODAY, 'start_date' => '2026-12-01']);
        $late = $this->makeProject($user, ['name' => 'Late', 'deadline' => '2026-12-05', 'start_date' => '2026-12-01']);
        $this->makeProject($user, ['name' => 'Finished', 'deadline' => '2026-12-08', 'status' => 'Completed', 'start_date' => '2026-12-01']);
        $this->event($user, '2026-12-10', '15:00', '16:00', ['event_type' => 'dentist', 'is_fixed' => true, 'title' => 'Dentist']);
        $this->event($user, '2026-12-08', '09:00', '10:00', ['event_type' => 'lecture', 'is_fixed' => true, 'title' => 'Lecture']);
        $plan = $this->postJson('/api/self-study/plans', ['name' => 'Master Java', 'end_date' => '2026-12-30', 'daily_hours' => 1])->assertCreated()->json('plan.id');

        $rows = $this->getJson('/api/dashboard/deadlines')->assertOk()->json('upcoming_deadlines');

        $this->assertSame(['Late', 'Due today', 'Databases', 'Dentist', 'Master Java'], array_column($rows, 'title'));
        $by = collect($rows)->keyBy('title');
        $this->assertSame([-2, 'Overdue', true], [$by['Late']['days_remaining'], $by['Late']['deadline_status'], $by['Late']['warning']]);
        $this->assertSame([0, 'Due today'], [$by['Due today']['days_remaining'], $by['Due today']['deadline_status']]);
        $this->assertSame([2, 'Due within 3 days', 'exam', "/exams/{$exam->id}"], [$by['Databases']['days_remaining'], $by['Databases']['deadline_status'], $by['Databases']['type'], $by['Databases']['link']]);
        $this->assertSame([3, 'Due within 3 days', 'fixed_event', '/calendar'], [$by['Dentist']['days_remaining'], $by['Dentist']['deadline_status'], $by['Dentist']['type'], $by['Dentist']['link']]);
        $this->assertSame([23, 'Later', false, "/self-study/plans/$plan"], [$by['Master Java']['days_remaining'], $by['Master Java']['deadline_status'], $by['Master Java']['warning'], $by['Master Java']['link']]);
        $this->assertIsNumeric($by['Databases']['progress']);
        $this->assertNull($by['Dentist']['progress']);
        $this->assertSame("/projects/{$late->id}", $by['Late']['link']);
        $this->assertNotNull($today->id);
    }

    public function test_deadline_status_bands(): void
    {
        $user = $this->user();
        foreach (['Three' => '2026-12-10', 'Soon' => '2026-12-12', 'Seven' => '2026-12-14', 'Eight' => '2026-12-15', 'Later' => '2026-12-20'] as $name => $date) {
            $this->makeProject($user, ['name' => $name, 'deadline' => $date, 'start_date' => '2026-12-01']);
        }

        $by = collect($this->getJson('/api/dashboard/deadlines')->json('upcoming_deadlines'))->keyBy('title');

        $this->assertSame('Due within 3 days', $by['Three']['deadline_status']);           // 3 days
        $this->assertTrue($by['Three']['warning']);
        $this->assertSame('Due within 7 days', $by['Soon']['deadline_status']);            // 5 days
        $this->assertFalse($by['Soon']['warning']);
        $this->assertSame('Due within 7 days', $by['Seven']['deadline_status']);           // 7 days is still "within 7 days"
        $this->assertSame('Later', $by['Eight']['deadline_status']);                       // 8 days is later
        $this->assertSame('Later', $by['Later']['deadline_status']);
    }

    public function test_missed_work_lists_missed_and_overdue_items_only(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['exam_date' => '2027-01-30', 'study_start_date' => '2026-11-01']);
        $lesson = $this->makeLesson($exam);
        $this->makeSession($exam, $lesson, ['scheduled_date' => '2026-12-05', 'status' => 'Missed', 'title' => 'Missed exam session']);
        $this->event($user, self::TODAY, '08:00', '09:00', ['title' => 'Overdue task']);                                  // time passed, never completed
        $this->event($user, self::TODAY, '09:30', '10:30', ['title' => 'Done task', 'status' => 'Completed']);
        $this->event($user, self::TODAY, '15:00', '16:00', ['title' => 'Still to come']);
        $this->event($user, '2026-12-06', '09:00', '10:00', ['title' => 'Moved away', 'status' => 'Rescheduled']);
        $this->event($user, '2026-10-01', '09:00', '10:00', ['title' => 'Too old', 'status' => 'Missed']);

        $rows = $this->getJson('/api/dashboard/missed')->assertOk()->json('missed_items');

        $this->assertSame(['Overdue task', 'Missed exam session'], array_column($rows, 'title'));    // newest first
        $this->assertSame(['Overdue', 'Missed'], array_column($rows, 'status'));
        foreach (['date', 'start_time', 'end_time', 'event_type', 'related_name', 'can_reschedule'] as $key) {
            $this->assertArrayHasKey($key, $rows[0]);
        }
        $this->assertSame('2026-12-05', $rows[1]['date']);
        $this->assertSame($exam->name, $rows[1]['related_name']);
        $this->assertTrue($rows[1]['can_reschedule']);
        $this->assertSame(2, StudySession::count() + CalendarEvent::where('title', 'Overdue task')->count());   // nothing was deleted
    }

    public function test_loading_the_dashboard_moves_overdue_work_like_the_timetable_does(): void
    {
        $user = $this->user();
        $old = $this->event($user, self::TODAY, '08:00', '09:00', ['title' => 'Overdue task']);

        $this->getJson('/api/dashboard')->assertOk();

        $this->assertSame('Rescheduled', $old->refresh()->status);                           // missed 10 minutes after it ended, then moved
        $this->assertSame(1, CalendarEvent::where('status', 'Pending')->count());
        $this->assertSame(1, $this->progress()['total_tasks']);                                 // still one task, not two
    }

    // ------------------------------------------------------------------ read-only

    public function test_the_dashboard_never_creates_or_changes_records(): void
    {
        $user = $this->user();
        $exam = $this->makeExam($user, ['exam_date' => '2027-01-30', 'study_start_date' => '2026-12-01']);
        $this->makeSession($exam, $this->makeLesson($exam), ['scheduled_date' => '2026-12-09']);
        $project = $this->makeProject($user, ['deadline' => '2027-01-30']);
        $this->makeProjectSession($project, null, ['scheduled_date' => '2026-12-09']);
        $this->event($user, '2026-12-09', '15:00', '16:00');
        $this->event($user, self::TODAY, '15:00', '16:00');

        $counts = fn () => [StudySession::count(), ProjectSession::count(), CalendarEvent::count()];
        $before = $counts();
        $stamp = CalendarEvent::max('updated_at');

        foreach (['', '/today', '/progress', '/deadlines', '/missed', ''] as $path) {
            $this->getJson('/api/dashboard'.$path)->assertOk();
        }

        $this->assertSame($before, $counts());
        $this->assertEquals($stamp, CalendarEvent::max('updated_at'));
    }
}
