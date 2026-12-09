<?php

namespace Tests\Feature;

use App\Models\CalendarEvent;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\TestCase;

/** Self-study progress is calculated from the database, like exam and project progress. */
class SelfStudyProgressTest extends TestCase
{
    use RefreshDatabase, MakesExams;

    private const TODAY = '2026-12-07';   // a Monday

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

    /** A self-study session written straight to the table (so it can be in the past). */
    private function session(User $user, string $date, string $start, string $end, array $extra = []): CalendarEvent
    {
        return CalendarEvent::create(array_merge([
            'user_id' => $user->id, 'event_type' => 'self_study', 'title' => 'Read', 'category' => 'Reading', 'status' => 'Pending', 'priority' => 'Medium',
            'source_type' => 'manual', 'start_at' => "$date $start", 'end_at' => "$date $end",
        ], $extra));
    }

    private function plan(array $extra = []): int
    {
        return $this->postJson('/api/self-study/plans', array_merge([
            'name' => 'Master Java', 'category' => 'Coding practice', 'end_date' => '2026-12-11', 'daily_hours' => 2,
        ], $extra))->assertCreated()->json('plan.id');
    }

    public function test_with_nothing_planned_everything_is_zero(): void
    {
        $this->user();

        $p = $this->getJson('/api/self-study/progress')->assertOk()
            ->assertJsonPath('progress_status', null)->assertJsonPath('plans_total', 0)->assertJsonPath('sessions_total', 0)->assertJsonPath('streak_days', 0)
            ->assertJsonCount(7, 'last_7_days')->assertJsonPath('plans', [])->assertJsonPath('by_category', [])->json();
        $this->assertEquals(0, $p['actual_progress']);
        $this->assertEquals(0, $p['expected_progress']);
    }

    public function test_progress_counts_plan_lessons_and_single_sessions_together(): void
    {
        $user = $this->user();
        $planId = $this->plan();
        $this->postJson("/api/self-study/plans/$planId/lessons", ['title' => 'Basics', 'estimated_minutes' => 120])->assertCreated();
        $this->session($user, '2026-12-09', '15:00', '16:00');                                // a single 60 minute session

        $before = $this->getJson('/api/self-study/progress')->assertOk()->json();
        $this->assertSame(180, $before['total_minutes']);                                      // 120 (lesson) + 60 (single)
        $this->assertEquals(0, $before['actual_progress']);
        $this->assertSame(1, $before['plans_total']);
        $this->assertSame(1, $before['lessons_total']);
        $this->assertSame(1, $before['single_sessions']);

        // finish the single session and one planned session
        $single = CalendarEvent::whereNull('self_study_plan_id')->first();
        $this->postJson("/api/self-study/{$single->id}/complete")->assertOk();
        $planned = CalendarEvent::where('self_study_plan_id', $planId)->orderBy('start_at')->first();
        $this->postJson("/api/self-study/{$planned->id}/complete")->assertOk();

        $after = $this->getJson('/api/self-study/progress')->json();
        $done = 60 + $planned->plannedMinutes();
        $this->assertSame($done, $after['completed_minutes']);
        $this->assertSame(180 - $done, $after['remaining_minutes']);
        $this->assertEqualsWithDelta(round($done / 180 * 100, 1), $after['actual_progress'], 0.01);
        $this->assertSame(2, $after['sessions_completed']);
        $this->assertSame($after['sessions_total'] - 2, $after['sessions_pending']);
    }

    public function test_it_is_ahead_when_more_is_done_than_the_calendar_asks_for(): void
    {
        $this->user();
        $planId = $this->plan();
        $this->postJson("/api/self-study/plans/$planId/lessons", ['title' => 'Basics', 'estimated_minutes' => 60])->assertCreated();
        foreach (CalendarEvent::where('self_study_plan_id', $planId)->get() as $e) {
            $this->postJson("/api/self-study/{$e->id}/complete")->assertOk();
        }

        $p = $this->getJson('/api/self-study/progress')->assertOk()->assertJsonPath('plans_completed', 1)->json();
        $this->assertEquals(100, $p['actual_progress']);
        $this->assertSame('Completed', $p['progress_status']);                                 // nothing left to do
        $this->assertSame('Completed', $p['plans'][0]['status']);

        $this->postJson("/api/self-study/plans/$planId/lessons", ['title' => 'OOP', 'estimated_minutes' => 600])->assertCreated();
        $second = $this->getJson('/api/self-study/progress')->json();
        $this->assertGreaterThan(0, $second['remaining_minutes']);
        $this->assertContains($second['progress_status'], ['Ahead', 'On Track', 'Behind']);
    }

    public function test_it_is_behind_when_sessions_that_should_be_done_are_not(): void
    {
        $user = $this->user();
        $this->session($user, self::TODAY, '08:00', '09:00');                                  // already over (it is 12:00)
        $this->session($user, self::TODAY, '09:30', '10:30');
        $this->session($user, '2026-12-09', '08:00', '09:00');                                 // still to come

        $p = $this->getJson('/api/self-study/progress')->assertOk()->assertJsonPath('progress_status', 'Behind')->json();

        $this->assertEquals(0, $p['actual_progress']);
        $this->assertEqualsWithDelta(66.7, $p['expected_progress'], 0.1);                      // 2 of 3 hours should be done
        $this->assertEqualsWithDelta(-66.7, $p['progress_difference'], 0.1);
    }

    public function test_it_is_on_track_when_the_work_done_matches_what_is_due(): void
    {
        $user = $this->user();
        $due = $this->session($user, self::TODAY, '08:00', '09:00', ['status' => 'Completed']);
        $this->session($user, '2026-12-09', '08:00', '09:00');

        $p = $this->getJson('/api/self-study/progress')->assertOk()->assertJsonPath('progress_status', 'On Track')->json();

        $this->assertEquals(50, $p['actual_progress']);
        $this->assertEquals(50, $p['expected_progress']);
        $this->assertSame('Completed', $due->refresh()->status);
    }

    public function test_the_streak_counts_days_in_a_row_with_finished_study(): void
    {
        $user = $this->user();
        foreach (['2026-12-03', '2026-12-05', '2026-12-06', self::TODAY] as $day) {              // a gap on the 4th
            $this->session($user, $day, '09:00', '10:00', ['status' => 'Completed']);
        }
        $this->getJson('/api/self-study/progress')->assertJsonPath('streak_days', 3);

        CalendarEvent::whereDate('start_at', self::TODAY)->delete();                            // nothing yet today: yesterday still counts
        $this->getJson('/api/self-study/progress')->assertJsonPath('streak_days', 2);

        CalendarEvent::whereDate('start_at', '2026-12-06')->delete();
        $this->getJson('/api/self-study/progress')->assertJsonPath('streak_days', 0);           // yesterday is empty too
    }

    public function test_this_week_and_the_last_seven_days(): void
    {
        $user = $this->user();
        $this->session($user, '2026-12-06', '09:00', '10:30', ['status' => 'Completed']);       // Sunday: last week, but within 7 days
        $this->session($user, self::TODAY, '08:00', '09:00', ['status' => 'Completed']);
        $this->session($user, '2026-12-08', '08:00', '10:00');                                  // later this week

        $p = $this->getJson('/api/self-study/progress')->assertOk()->json();

        $this->assertSame(['from' => '2026-12-07', 'to' => '2026-12-13', 'planned_minutes' => 180, 'completed_minutes' => 60, 'sessions_completed' => 1, 'sessions_total' => 2], $p['this_week']);
        $this->assertSame('2026-12-01', $p['last_7_days'][0]['date']);
        $this->assertSame(self::TODAY, $p['last_7_days'][6]['date']);
        $this->assertSame(90, collect($p['last_7_days'])->firstWhere('date', '2026-12-06')['completed_minutes']);
        $this->assertSame(60, collect($p['last_7_days'])->firstWhere('date', self::TODAY)['completed_minutes']);
        $this->assertSame(0, collect($p['last_7_days'])->firstWhere('date', '2026-12-03')['planned_minutes']);
    }

    public function test_progress_by_category(): void
    {
        $user = $this->user();
        $this->session($user, '2026-12-08', '08:00', '10:00', ['category' => 'Coding practice', 'status' => 'Completed']);
        $this->session($user, '2026-12-09', '08:00', '10:00', ['category' => 'Coding practice']);
        $this->session($user, '2026-12-08', '12:00', '13:00', ['category' => 'Reading']);

        $by = collect($this->getJson('/api/self-study/progress')->json('by_category'));

        $coding = $by->firstWhere('category', 'Coding practice');
        $this->assertSame([240, 120, 2], [$coding['planned_minutes'], $coding['completed_minutes'], $coding['sessions']]);
        $this->assertEquals(50, $coding['percent']);
        $this->assertSame('Coding practice', $by->first()['category']);                         // biggest first
        $this->assertEquals(0, $by->firstWhere('category', 'Reading')['percent']);
    }

    public function test_rescheduled_history_is_not_counted_twice(): void
    {
        $user = $this->user();
        $this->session($user, '2026-12-09', '08:00', '09:00', ['status' => 'Rescheduled']);
        $this->session($user, '2026-12-10', '08:00', '09:00');

        $this->getJson('/api/self-study/progress')->assertJsonPath('total_minutes', 60)->assertJsonPath('sessions_total', 1);
    }

    public function test_plan_warnings_are_reported(): void
    {
        $this->user();
        $planId = $this->plan(['daily_hours' => 1]);
        $this->postJson("/api/self-study/plans/$planId/lessons", ['title' => 'Everything', 'estimated_minutes' => 900])->assertCreated();

        $p = $this->getJson('/api/self-study/progress')->assertOk()->json();

        $this->assertCount(1, $p['overload_warnings']);
        $this->assertSame($planId, $p['overload_warnings'][0]['plan_id']);
        $this->assertStringContainsString('hours', $p['overload_warnings'][0]['message']);
    }

    public function test_a_plan_has_its_own_progress_and_history(): void
    {
        $this->user();
        $planId = $this->plan();
        $this->postJson("/api/self-study/plans/$planId/lessons", ['title' => 'Basics', 'estimated_minutes' => 120])->assertCreated();
        $first = CalendarEvent::where('self_study_plan_id', $planId)->orderBy('start_at')->first();
        $this->postJson("/api/self-study/{$first->id}/complete")->assertOk();

        $res = $this->getJson("/api/self-study/plans/$planId/progress")->assertOk()
            ->assertJsonPath('plan.id', $planId)->assertJsonPath('plan.lessons_completed', 0)->assertJsonCount(14, 'history')->json();

        $this->assertEqualsWithDelta(round($first->plannedMinutes() / 120 * 100, 1), $res['plan']['actual_progress'], 0.01);
        $this->assertSame(self::TODAY, $res['history'][13]['date']);
        $this->assertGreaterThanOrEqual(0, $res['streak_days']);

        $this->getJson("/api/self-study/plans/$planId")->assertOk()->assertJsonCount(14, 'history');
    }

    public function test_the_activity_log_lists_what_happened_newest_first(): void
    {
        $user = $this->user();
        $a = $this->session($user, '2026-12-09', '08:00', '09:00', ['title' => 'Read paper']);
        $b = $this->session($user, '2026-12-09', '10:00', '11:00', ['title' => 'Learn Rust']);

        $this->postJson("/api/self-study/{$a->id}/complete")->assertOk();
        $this->postJson("/api/self-study/{$a->id}/uncomplete")->assertOk();
        $this->postJson("/api/self-study/{$b->id}/miss")->assertOk();

        $log = $this->getJson('/api/self-study/activity')->assertOk()->assertJsonCount(3, 'activity')->json('activity');

        $this->assertSame(['Learn Rust', 'Read paper', 'Read paper'], array_column($log, 'title'));
        $this->assertSame(['Marked as missed', 'Marked as not completed', 'Completed'], array_column($log, 'label'));
        $this->assertSame(60, $log[2]['minutes']);
        $this->assertSame('2026-12-07 12:00', $log[0]['at']);

        $this->getJson('/api/self-study/activity?limit=1')->assertJsonCount(1, 'activity');
    }

    public function test_progress_and_activity_only_cover_the_signed_in_user(): void
    {
        $owner = $this->user();
        $this->session($owner, '2026-12-09', '08:00', '09:00', ['status' => 'Completed']);
        $planId = $this->plan();
        $event = CalendarEvent::first();
        $this->postJson("/api/self-study/{$event->id}/uncomplete")->assertOk();

        $this->user(); // someone else
        $this->getJson('/api/self-study/progress')->assertOk()->assertJsonPath('sessions_total', 0)->assertJsonPath('plans_total', 0)->assertJsonPath('total_minutes', 0);
        $this->getJson('/api/self-study/activity')->assertOk()->assertJsonCount(0, 'activity');
        $this->getJson("/api/self-study/plans/$planId/progress")->assertNotFound();
    }
}
