<?php

namespace Tests\Feature;

use App\Models\CalendarEvent;
use App\Models\SelfStudyLesson;
use App\Models\SelfStudyPlan;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\TestCase;

/** "Master Java in 2 months": a plan with an end date, hours per day and lessons, scheduled automatically. */
class SelfStudyPlanTest extends TestCase
{
    use RefreshDatabase, MakesExams;

    private const TODAY = '2026-12-07';   // a Monday
    private const END = '2026-12-11';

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

    private function user(): User
    {
        $user = $this->makeUser();
        $user->update(['timezone' => 'UTC']);
        Sanctum::actingAs($user);

        return $user;
    }

    private function plan(array $extra = []): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/self-study/plans', array_merge([
            'name' => 'Master Java', 'category' => 'Coding practice', 'priority' => 'High', 'end_date' => self::END, 'daily_hours' => 2,
        ], $extra));
    }

    private function lesson(int $plan, string $title = 'Basics', int $minutes = 120, array $extra = []): \Illuminate\Testing\TestResponse
    {
        return $this->postJson("/api/self-study/plans/$plan/lessons", array_merge(['title' => $title, 'estimated_minutes' => $minutes], $extra));
    }

    private function sessions(int $planId)
    {
        return CalendarEvent::where('self_study_plan_id', $planId)->where('status', '!=', 'Rescheduled')->orderBy('start_at')->get();
    }

    public function test_a_plan_is_created_with_an_end_date_and_hours_per_day(): void
    {
        $user = $this->user();

        $res = $this->plan()->assertCreated()
            ->assertJsonPath('plan.name', 'Master Java')->assertJsonPath('plan.end_date', self::END)->assertJsonPath('plan.start_date', self::TODAY)
            ->assertJsonPath('plan.lessons_total', 0)->assertJsonPath('plan.status', 'Active')
            ->assertJsonPath('generation.sessions_created', 0);
        $this->assertEquals(2, $res->json('plan.daily_hours'));

        $this->assertDatabaseHas('self_study_plans', ['user_id' => $user->id, 'name' => 'Master Java', 'category' => 'Coding practice', 'priority' => 'High']);
        $this->getJson('/api/self-study/plans')->assertOk()->assertJsonCount(1, 'plans');
    }

    public function test_plan_validation(): void
    {
        $this->user();

        $this->plan(['name' => ''])->assertStatus(422)->assertJsonValidationErrors('name');
        $this->plan(['end_date' => null])->assertStatus(422)->assertJsonValidationErrors('end_date');
        $this->plan(['end_date' => '2026-12-01'])->assertStatus(422)->assertJsonValidationErrors('end_date');           // in the past
        $this->plan(['start_date' => '2026-12-20', 'end_date' => '2026-12-15'])->assertStatus(422)->assertJsonValidationErrors('end_date');
        $this->plan(['daily_hours' => 0])->assertStatus(422)->assertJsonValidationErrors('daily_hours');
        $this->plan(['daily_hours' => 13])->assertStatus(422)->assertJsonValidationErrors('daily_hours');
        $this->plan(['category' => 'Gardening'])->assertStatus(422)->assertJsonValidationErrors('category');
        $this->assertSame(0, SelfStudyPlan::count());
    }

    public function test_adding_lessons_schedules_sessions_within_the_hours_per_day_and_the_end_date(): void
    {
        $this->user();
        $id = $this->plan()->json('plan.id');

        $this->lesson($id, 'Basics', 120)->assertCreated()->assertJsonPath('plan.lessons_total', 1)->assertJsonPath('generation.overload_warning', false);
        $this->lesson($id, 'OOP', 180)->assertCreated()->assertJsonPath('plan.lessons_total', 2);

        $sessions = $this->sessions($id);
        $this->assertGreaterThanOrEqual(2, $sessions->count());
        $this->assertSame(300, (int) $sessions->sum(fn ($e) => $e->plannedMinutes()));         // every minute of every lesson is planned

        foreach ($sessions as $e) {
            $this->assertSame('self_study', $e->event_type);
            $this->assertSame('automatic', $e->generation_type);
            $this->assertSame('Pending', $e->status);
            $this->assertNotNull($e->self_study_lesson_id);
            $this->assertGreaterThanOrEqual(self::TODAY, $e->start_at->toDateString());       // never in the past
            $this->assertLessThanOrEqual(self::END, $e->start_at->toDateString());            // never after the end date
            $this->assertGreaterThanOrEqual('04:00', $e->start_at->format('H:i'));            // never in sleep time
            $this->assertLessThanOrEqual(90, $e->plannedMinutes());
        }
        foreach ($sessions->groupBy(fn ($e) => $e->start_at->toDateString()) as $day) {
            $this->assertLessThanOrEqual(120, $day->sum(fn ($e) => $e->plannedMinutes()));    // 2 hours a day
        }
    }

    public function test_the_sessions_are_the_same_records_in_the_timetable_and_the_calendar(): void
    {
        $this->user();
        $id = $this->plan()->json('plan.id');
        $this->lesson($id, 'Basics', 120)->assertCreated();
        $first = $this->sessions($id)->first();

        $calendar = collect($this->getJson('/api/calendar?start='.self::TODAY.'&end='.self::END)->assertOk()->json('events'))->firstWhere('id', 'event-'.$first->id);
        $timetable = collect($this->getJson('/api/timetable/day?date='.$first->start_at->toDateString())->assertOk()->json('entries'))->firstWhere('id', 'event-'.$first->id);

        $this->assertSame('self_study', $calendar['event_type']);
        $this->assertSame('Master Java', $calendar['related_name']);
        $this->assertSame('Basics', $calendar['plan_lesson']['title']);
        $this->assertSame('AUTO', $timetable['origin']);
        $this->assertSame($calendar['start_time'], $timetable['start_time']);
        $this->assertSame($this->sessions($id)->count(), CalendarEvent::where('self_study_plan_id', $id)->count());   // no copies

        $this->getJson("/api/self-study/plans/$id")->assertOk()->assertJsonCount($this->sessions($id)->count(), 'sessions')->assertJsonPath('sessions.0.plan.name', 'Master Java');
    }

    public function test_completing_sessions_moves_lesson_and_plan_progress_and_undoing_reverses_it(): void
    {
        $this->user();
        $id = $this->plan()->json('plan.id');
        $lessonId = $this->lesson($id, 'Basics', 120)->json('lesson.id');
        $sessions = $this->sessions($id);

        $first = $sessions->first();
        $res = $this->postJson("/api/self-study/{$first->id}/complete")->assertOk()->assertJsonPath('progress.type', 'self_study')->assertJsonPath('progress.id', $id);
        $this->assertSame($first->plannedMinutes(), SelfStudyLesson::findOrFail($lessonId)->completed_minutes);
        $this->assertEqualsWithDelta(round($first->plannedMinutes() / 120 * 100, 1), $res->json('progress.actual_progress'), 0.01);

        $this->postJson("/api/self-study/{$first->id}/complete")->assertOk();                  // twice: still counted once
        $this->assertSame($first->plannedMinutes(), SelfStudyLesson::findOrFail($lessonId)->completed_minutes);

        foreach ($sessions->skip(1) as $e) {
            $this->postJson("/api/timetable/event-{$e->id}/complete")->assertOk();           // the Timetable completes the same record
        }
        $lesson = SelfStudyLesson::findOrFail($lessonId);
        $this->assertSame(120, $lesson->completed_minutes);
        $this->assertSame('Completed', $lesson->status);
        $detail = $this->getJson("/api/self-study/plans/$id")->assertJsonPath('plan.status', 'Completed')->assertJsonPath('plan.lessons_completed', 1);
        $this->assertEquals(100, $detail->json('plan.actual_progress'));

        $this->postJson("/api/self-study/{$first->id}/uncomplete")->assertOk();
        $lesson->refresh();
        $this->assertSame(120 - $first->plannedMinutes(), $lesson->completed_minutes);
        $this->assertSame('In progress', $lesson->status);
        $this->assertGreaterThanOrEqual(0, $lesson->completed_minutes);
    }

    public function test_it_warns_when_the_lessons_do_not_fit_before_the_end_date(): void
    {
        $this->user();
        $id = $this->plan(['daily_hours' => 1])->json('plan.id');                                // 5 days x 1 hour = 5 hours of room

        $res = $this->lesson($id, 'Everything', 600)->assertCreated()->assertJsonPath('generation.overload_warning', true);

        $this->assertGreaterThan(0, $res->json('generation.remaining_minutes'));
        $this->assertStringContainsString('Increase the hours per day', $res->json('generation.overload_message'));
        $this->assertTrue($res->json('plan.overload_warning'));
        $this->assertLessThanOrEqual(300, (int) $this->sessions($id)->sum(fn ($e) => $e->plannedMinutes()));
    }

    public function test_regenerating_keeps_finished_work_and_never_duplicates(): void
    {
        $this->user();
        $id = $this->plan()->json('plan.id');
        $this->lesson($id, 'Basics', 180)->assertCreated();
        $done = $this->sessions($id)->first();
        $this->postJson("/api/self-study/{$done->id}/complete")->assertOk();
        $before = CalendarEvent::where('self_study_plan_id', $id)->count();

        $this->postJson("/api/self-study/plans/$id/generate")->assertOk();
        $this->postJson("/api/self-study/plans/$id/generate")->assertOk();

        $this->assertSame($before, CalendarEvent::where('self_study_plan_id', $id)->count());
        $this->assertSame('Completed', CalendarEvent::findOrFail($done->id)->status);
        $this->assertSame(180, (int) $this->sessions($id)->sum(fn ($e) => $e->plannedMinutes()));   // the rest was re-planned around it
    }

    public function test_changing_the_hours_or_the_end_date_reschedules_the_open_sessions(): void
    {
        $this->user();
        $id = $this->plan(['daily_hours' => 1])->json('plan.id');
        $this->lesson($id, 'Basics', 240)->assertCreated();

        $res = $this->putJson("/api/self-study/plans/$id", ['daily_hours' => 3])->assertOk();
        $this->assertEquals(3, $res->json('plan.daily_hours'));

        foreach ($this->sessions($id)->groupBy(fn ($e) => $e->start_at->toDateString()) as $day) {
            $this->assertLessThanOrEqual(180, $day->sum(fn ($e) => $e->plannedMinutes()));
        }
        $this->assertSame(240, (int) $this->sessions($id)->sum(fn ($e) => $e->plannedMinutes()));

        $this->putJson("/api/self-study/plans/$id", ['end_date' => '2026-12-31', 'name' => 'Master Java 21'])->assertOk()->assertJsonPath('plan.name', 'Master Java 21');
        $this->assertSame(240, (int) $this->sessions($id)->sum(fn ($e) => $e->plannedMinutes()));
    }

    public function test_sessions_never_overlap_a_lecture_or_other_work(): void
    {
        $this->user();
        $this->postJson('/api/calendar/events', [
            'title' => 'Database lecture', 'event_type' => 'lecture', 'start_at' => self::TODAY.' 08:00', 'end_at' => self::TODAY.' 16:00', 'conflict_action' => 'move',
        ])->assertCreated();
        $id = $this->plan(['daily_hours' => 3])->json('plan.id');

        $this->lesson($id, 'Basics', 240)->assertCreated();
        $this->lesson($id, 'OOP', 240)->assertCreated();

        $sessions = CalendarEvent::where('event_type', 'self_study')->where('status', 'Pending')->orderBy('start_at')->get();
        $this->assertSame(480, (int) $sessions->sum(fn ($e) => $e->plannedMinutes()));
        foreach ($sessions as $a) {
            if ($a->start_at->toDateString() === self::TODAY) {
                $this->assertTrue($a->end_at->format('H:i') <= '08:00' || $a->start_at->format('H:i') >= '16:00', 'overlaps the lecture');
            }
            foreach ($sessions as $b) {
                if ($a->id < $b->id && $a->start_at->toDateString() === $b->start_at->toDateString()) {
                    $this->assertTrue($a->end_at <= $b->start_at || $b->end_at <= $a->start_at, 'two sessions overlap');
                }
            }
        }
    }

    public function test_lessons_can_be_edited_and_deleted_without_losing_finished_work(): void
    {
        $this->user();
        $id = $this->plan()->json('plan.id');
        $lessonId = $this->lesson($id, 'Basics', 180)->json('lesson.id');
        $done = $this->sessions($id)->first();
        $this->postJson("/api/self-study/{$done->id}/complete")->assertOk();

        $this->putJson("/api/self-study/plans/$id/lessons/$lessonId", ['title' => 'Java basics', 'estimated_minutes' => 240])
            ->assertOk()->assertJsonPath('lesson.title', 'Java basics')->assertJsonPath('lesson.estimated_minutes', 240);
        $this->assertSame(240, (int) $this->sessions($id)->sum(fn ($e) => $e->plannedMinutes()));

        $this->deleteJson("/api/self-study/plans/$id/lessons/$lessonId")->assertOk()->assertJsonPath('plan.lessons_total', 0);

        $this->assertSame(0, SelfStudyLesson::count());
        $this->assertSame(0, CalendarEvent::where('status', 'Pending')->count());               // open sessions are gone
        $kept = CalendarEvent::findOrFail($done->id);
        $this->assertSame('Completed', $kept->status);                                          // the finished one stays as history
        $this->assertNull($kept->self_study_lesson_id);
    }

    public function test_deleting_a_plan_removes_its_open_sessions_and_keeps_completed_ones(): void
    {
        $this->user();
        $id = $this->plan()->json('plan.id');
        $this->lesson($id, 'Basics', 180)->assertCreated();
        $done = $this->sessions($id)->first();
        $this->postJson("/api/self-study/{$done->id}/complete")->assertOk();

        $this->deleteJson("/api/self-study/plans/$id")->assertOk();

        $this->assertSame(0, SelfStudyPlan::count());
        $this->assertSame(0, SelfStudyLesson::count());
        $this->assertSame(1, CalendarEvent::count());
        $this->assertSame('Completed', CalendarEvent::first()->status);
        $this->assertNull(CalendarEvent::first()->self_study_plan_id);
    }

    public function test_missed_plan_work_moves_to_a_free_slot_before_the_end_date(): void
    {
        $this->user();
        $id = $this->plan()->json('plan.id');
        $this->lesson($id, 'Basics', 60)->assertCreated();
        $session = $this->sessions($id)->first();

        $res = $this->postJson("/api/self-study/{$session->id}/miss", ['redistribute' => true])->assertOk();

        $this->assertSame('Rescheduled', CalendarEvent::findOrFail($session->id)->status);
        $new = CalendarEvent::findOrFail($res->json('task.id'));
        $this->assertSame($id, $new->self_study_plan_id);                                      // still part of the plan
        $this->assertLessThanOrEqual(self::END, $new->start_at->toDateString());
        $this->assertSame('Pending', $new->status);
    }

    public function test_plans_belong_to_their_owner(): void
    {
        $this->user();
        $id = $this->plan()->json('plan.id');
        $lessonId = $this->lesson($id, 'Basics', 60)->json('lesson.id');

        $this->user(); // another user
        $this->getJson('/api/self-study/plans')->assertOk()->assertJsonCount(0, 'plans');
        $this->getJson("/api/self-study/plans/$id")->assertNotFound();
        $this->putJson("/api/self-study/plans/$id", ['name' => 'Mine now'])->assertNotFound();
        $this->deleteJson("/api/self-study/plans/$id")->assertNotFound();
        $this->postJson("/api/self-study/plans/$id/generate")->assertNotFound();
        $this->postJson("/api/self-study/plans/$id/lessons", ['title' => 'X', 'estimated_minutes' => 30])->assertNotFound();
        $this->putJson("/api/self-study/plans/$id/lessons/$lessonId", ['title' => 'X'])->assertNotFound();
        $this->deleteJson("/api/self-study/plans/$id/lessons/$lessonId")->assertNotFound();
        $this->assertSame('Master Java', SelfStudyPlan::findOrFail($id)->name);
    }

    public function test_lesson_validation(): void
    {
        $this->user();
        $id = $this->plan()->json('plan.id');

        $this->lesson($id, '', 60)->assertStatus(422)->assertJsonValidationErrors('title');
        $this->lesson($id, 'Short', 2)->assertStatus(422)->assertJsonValidationErrors('estimated_minutes');
        $this->assertSame(0, SelfStudyLesson::count());
    }
}
