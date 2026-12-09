<?php

namespace Tests\Feature;

use App\Models\CalendarEvent;
use App\Models\SelfStudyLog;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\MakesExams;
use Tests\Concerns\MakesProjects;
use Tests\TestCase;

/** Self study: one calendar_events row shown in the Self Study page, the Timetable and the Calendar. */
class SelfStudyTest extends TestCase
{
    use RefreshDatabase, MakesExams, MakesProjects;

    private const TODAY = '2026-12-07';
    private const DAY = '2026-12-08';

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

    private function store(array $extra = []): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/self-study', array_merge([
            'title' => 'Learn Rust', 'category' => 'Coding practice', 'priority' => 'High', 'date' => self::DAY,
            'start_time' => '15:00', 'end_time' => '16:00', 'estimated_minutes' => 60,
        ], $extra));
    }

    /** @return array{0:\App\Models\Exam,1:\App\Models\Lesson} */
    private function exam(User $user): array
    {
        $exam = $this->makeExam($user, ['exam_date' => '2027-01-30', 'study_start_date' => self::TODAY]);

        return [$exam, $this->makeLesson($exam, ['title' => 'SQL', 'estimated_minutes' => 240])];
    }

    public function test_a_user_lists_only_their_own_tasks(): void
    {
        $this->user();
        $id = $this->store()->assertCreated()->json('task.id');
        $this->getJson('/api/self-study')->assertOk()->assertJsonCount(1, 'tasks')->assertJsonPath('tasks.0.id', $id);

        $this->user(); // another user
        $this->getJson('/api/self-study')->assertOk()->assertJsonCount(0, 'tasks')->assertJsonPath('summary.total_tasks', 0);
        $this->getJson("/api/self-study/$id")->assertNotFound();
        $this->postJson("/api/self-study/$id/complete")->assertNotFound();
        $this->deleteJson("/api/self-study/$id")->assertNotFound();
        $this->assertSame('Pending', CalendarEvent::findOrFail($id)->status);
    }

    public function test_an_unlinked_task_can_be_created(): void
    {
        $user = $this->user();

        $this->store()->assertCreated()
            ->assertJsonPath('task.label', 'SELF STUDY')->assertJsonPath('task.study_category', 'Coding practice')
            ->assertJsonPath('task.origin', 'MANUAL')->assertJsonPath('task.linked', false)->assertJsonPath('task.estimated_minutes', 60)
            ->assertJsonPath('task.start_time', '15:00')->assertJsonPath('task.end_time', '16:00')->assertJsonPath('task.priority', 'High');

        $this->assertSame(1, CalendarEvent::count());
        $this->assertDatabaseHas('calendar_events', [
            'user_id' => $user->id, 'event_type' => 'self_study', 'category' => 'Coding practice', 'source_type' => 'manual',
            'lesson_id' => null, 'project_task_id' => null, 'estimated_minutes' => 60, 'generation_type' => 'manual', 'status' => 'Pending',
        ]);
    }

    public function test_a_task_can_be_linked_to_an_exam_lesson(): void
    {
        [$exam, $lesson] = $this->exam($this->user());

        $this->store(['exam_id' => $exam->id, 'lesson_id' => $lesson->id])->assertCreated()
            ->assertJsonPath('task.linked', true)->assertJsonPath('task.exam.id', $exam->id)->assertJsonPath('task.lesson.id', $lesson->id);

        $this->assertDatabaseHas('calendar_events', ['event_type' => 'self_study', 'source_type' => 'exam', 'source_id' => $exam->id, 'lesson_id' => $lesson->id]);
    }

    public function test_a_task_can_be_linked_to_a_project_task(): void
    {
        $user = $this->user();
        $project = $this->makeProject($user, ['start_date' => self::TODAY, 'deadline' => '2027-01-30']);
        $task = $this->makeTask($project, ['estimated_minutes' => 240]);

        $this->store(['project_id' => $project->id, 'project_task_id' => $task->id])->assertCreated()
            ->assertJsonPath('task.project.id', $project->id)->assertJsonPath('task.project_task.id', $task->id);

        $this->assertDatabaseHas('calendar_events', ['event_type' => 'self_study', 'source_type' => 'project', 'project_task_id' => $task->id]);
    }

    public function test_someone_elses_exam_or_a_mismatched_link_is_refused(): void
    {
        [$exam, $lesson] = $this->exam($this->makeUser());
        $project = $this->makeProject($this->user(), ['start_date' => self::TODAY, 'deadline' => '2027-01-30']);

        $this->store(['lesson_id' => $lesson->id])->assertStatus(422)->assertJsonValidationErrors('lesson_id');
        $this->store(['exam_id' => $exam->id, 'project_id' => $project->id])->assertStatus(422)->assertJsonValidationErrors('exam_id');
        $this->assertSame(0, CalendarEvent::count());
    }

    public function test_it_cannot_be_scheduled_in_sleep_time(): void
    {
        $this->user();

        $this->store(['start_time' => '01:00', 'end_time' => '02:00'])->assertStatus(422)->assertJsonPath('code', 'sleep_time');
        $this->assertSame(0, CalendarEvent::count());
    }

    public function test_it_cannot_overlap_a_fixed_event_and_suggests_free_slots(): void
    {
        $this->user();
        $this->postJson('/api/calendar/events', [
            'title' => 'Database lecture', 'event_type' => 'lecture', 'start_at' => self::DAY.' 15:00', 'end_at' => self::DAY.' 17:00', 'conflict_action' => 'move',
        ])->assertCreated();

        $this->store()->assertStatus(422)->assertJsonPath('code', 'slot_occupied')
            ->assertJsonPath('conflicts.0.title', 'Database lecture')->assertJsonStructure(['suggestions' => [['date', 'start_time', 'end_time']]]);
        $this->assertSame(0, CalendarEvent::where('event_type', 'self_study')->count());
    }

    public function test_it_cannot_overlap_another_task(): void
    {
        $this->user();
        $this->store()->assertCreated();

        $this->store(['title' => 'Second', 'start_time' => '15:30', 'end_time' => '16:30'])->assertStatus(422)->assertJsonPath('code', 'slot_occupied');
        $this->assertSame(1, CalendarEvent::count());
    }

    public function test_it_can_be_placed_automatically_in_the_next_free_slot(): void
    {
        $this->user();

        $res = $this->postJson('/api/self-study', ['title' => 'Read paper', 'date' => self::DAY, 'estimated_minutes' => 60, 'auto_schedule' => true])
            ->assertCreated()->assertJsonPath('auto_scheduled', true)->assertJsonPath('task.generation_type', 'automatic')->assertJsonPath('task.origin', 'AUTO');

        $this->assertGreaterThanOrEqual('04:00', $res->json('task.start_time'));   // never in sleep time
        $this->assertSame(self::DAY, $res->json('task.date'));
    }

    public function test_validation_rules(): void
    {
        $this->user();

        $this->store(['title' => ''])->assertStatus(422)->assertJsonValidationErrors('title');
        $this->store(['date' => null])->assertStatus(422)->assertJsonValidationErrors('date');
        $this->store(['estimated_minutes' => 4, 'start_time' => null, 'end_time' => null])->assertStatus(422)->assertJsonValidationErrors('estimated_minutes');
        $this->store(['start_time' => '16:00', 'end_time' => '15:00'])->assertStatus(422)->assertJsonValidationErrors('end_time');
        $this->store(['date' => self::TODAY, 'start_time' => '05:00', 'end_time' => '06:00'])->assertStatus(422)->assertJsonValidationErrors('start_time'); // already passed
        $this->store(['category' => 'Gardening'])->assertStatus(422)->assertJsonValidationErrors('category');
        $this->assertSame(0, CalendarEvent::count());
    }

    public function test_completing_an_unlinked_task_changes_only_self_study_statistics(): void
    {
        $user = $this->user();
        [$exam, $lesson] = $this->exam($user);
        $id = $this->store()->json('task.id');

        $this->postJson("/api/self-study/$id/complete")->assertOk()
            ->assertJsonPath('task.status', 'Completed')->assertJsonPath('task.completed_minutes', 60)->assertJsonPath('task.progress_percent', 100)
            ->assertJsonPath('progress', null);

        $event = CalendarEvent::findOrFail($id);
        $this->assertNotNull($event->completed_at);
        $this->assertSame(60, $event->completed_minutes);
        $this->assertSame(0, $lesson->refresh()->completed_minutes);                      // exam progress untouched
        $this->assertDatabaseHas('self_study_logs', ['calendar_event_id' => $id, 'action' => 'task_completed', 'new_status' => 'Completed']);

        $summary = $this->getJson('/api/self-study/summary')->assertOk()
            ->assertJsonPath('total_tasks', 1)->assertJsonPath('completed_tasks', 1)->assertJsonPath('pending_tasks', 0)
            ->assertJsonPath('planned_minutes', 60)->assertJsonPath('completed_minutes', 60)->json();
        $this->assertEquals(1, $summary['planned_hours']);
        $this->assertEquals(1, $summary['completed_hours']);
        $this->assertEquals(100, $summary['progress_percent']);
    }

    public function test_completing_an_exam_linked_task_updates_the_lesson_progress(): void
    {
        [$exam, $lesson] = $this->exam($this->user());
        $id = $this->store(['exam_id' => $exam->id, 'lesson_id' => $lesson->id])->json('task.id');

        $this->postJson("/api/self-study/$id/complete")->assertOk()->assertJsonPath('progress.type', 'exam')->assertJsonPath('progress.id', $exam->id);

        $this->assertSame(60, $lesson->refresh()->completed_minutes);
    }

    public function test_completing_a_project_linked_task_updates_the_project_task(): void
    {
        $user = $this->user();
        $project = $this->makeProject($user, ['start_date' => self::TODAY, 'deadline' => '2027-01-30']);
        $task = $this->makeTask($project, ['estimated_minutes' => 240]);
        $id = $this->store(['project_id' => $project->id, 'project_task_id' => $task->id])->json('task.id');

        $this->postJson("/api/self-study/$id/complete")->assertOk()->assertJsonPath('progress.type', 'project');

        $this->assertSame(60, $task->refresh()->completed_minutes);
    }

    public function test_uncomplete_reverses_progress_safely(): void
    {
        [$exam, $lesson] = $this->exam($this->user());
        $id = $this->store(['exam_id' => $exam->id, 'lesson_id' => $lesson->id])->json('task.id');

        $this->postJson("/api/self-study/$id/complete")->assertOk();
        $this->postJson("/api/self-study/$id/complete")->assertOk();                      // twice: still only one hour
        $this->assertSame(60, $lesson->refresh()->completed_minutes);

        $this->postJson("/api/self-study/$id/uncomplete")->assertOk()->assertJsonPath('task.status', 'Pending')->assertJsonPath('task.completed_minutes', 0);

        $event = CalendarEvent::findOrFail($id);
        $this->assertNull($event->completed_at);
        $this->assertSame(0, $event->completed_minutes);
        $this->assertSame(0, $lesson->refresh()->completed_minutes);                      // never negative

        $this->postJson("/api/self-study/$id/uncomplete")->assertStatus(422);              // nothing left to reverse
        $this->assertSame(0, $lesson->refresh()->completed_minutes);
    }

    public function test_a_missed_task_can_be_rescheduled(): void
    {
        $this->user();
        $id = $this->store()->json('task.id');

        $this->postJson("/api/self-study/$id/miss")->assertOk()->assertJsonPath('task.status', 'Missed');

        $res = $this->postJson("/api/self-study/$id/reschedule", ['scheduled_date' => '2026-12-09', 'start_time' => '14:00', 'end_time' => '15:00'])
            ->assertOk()->assertJsonPath('task.status', 'Pending')->assertJsonPath('task.date', '2026-12-09')->assertJsonPath('task.start_time', '14:00');

        $this->assertSame('Rescheduled', CalendarEvent::findOrFail($id)->status);        // history kept
        $this->assertNotSame($id, $res->json('task.id'));
        $this->assertSame(1, CalendarEvent::where('event_type', 'self_study')->where('status', 'Pending')->count());
        $this->getJson('/api/self-study/summary')->assertJsonPath('total_tasks', 1);       // history is not counted again
    }

    public function test_the_calendar_and_the_timetable_show_the_same_record(): void
    {
        $this->user();
        $id = $this->store()->assertCreated()->json('task.id');

        $calendar = collect($this->getJson('/api/calendar?start='.self::DAY.'&end='.self::DAY)->assertOk()->json('events'))->firstWhere('id', "event-$id");
        $timetable = collect($this->getJson('/api/timetable/day?date='.self::DAY)->assertOk()->json('entries'))->firstWhere('id', "event-$id");

        $this->assertSame('self_study', $calendar['event_type']);
        $this->assertSame('self_study', $calendar['category']);
        $this->assertSame('Coding practice', $calendar['study_category']);
        $this->assertSame(['Learn Rust', '15:00', '16:00'], [$calendar['title'], $calendar['start_time'], $calendar['end_time']]);
        $this->assertSame([$calendar['title'], $calendar['start_time'], $calendar['end_time']], [$timetable['title'], $timetable['start_time'], $timetable['end_time']]);
        $this->assertSame('MANUAL', $timetable['origin']);
        $this->assertSame(1, CalendarEvent::count());                                      // one record, no copies

        // complete it in the Timetable: the Self Study page and the Calendar follow
        $this->postJson("/api/timetable/event-$id/complete")->assertOk();
        $this->getJson("/api/self-study/$id")->assertJsonPath('task.status', 'Completed');
        $this->assertSame('Completed', collect($this->getJson('/api/calendar?start='.self::DAY.'&end='.self::DAY)->json('events'))->firstWhere('id', "event-$id")['status']);

        // and back in the Calendar's own update
        $this->putJson("/api/calendar/events/$id", ['status' => 'Pending'])->assertOk();
        $this->getJson("/api/self-study/$id")->assertJsonPath('task.status', 'Pending')->assertJsonPath('task.completed_minutes', 0);
        $this->assertSame(1, CalendarEvent::count());
    }

    public function test_a_task_added_in_the_timetable_appears_in_self_study(): void
    {
        $this->user();
        $this->postJson('/api/timetable/manual', ['title' => 'Read chapter', 'date' => self::DAY, 'start_time' => '13:00', 'end_time' => '14:30'])->assertCreated();

        $this->getJson('/api/self-study')->assertOk()->assertJsonCount(1, 'tasks')
            ->assertJsonPath('tasks.0.title', 'Read chapter')->assertJsonPath('tasks.0.estimated_minutes', 90)->assertJsonPath('tasks.0.study_category', 'General learning');
        $this->assertSame(1, CalendarEvent::count());
    }

    public function test_editing_updates_every_view_and_moving_keeps_history(): void
    {
        $this->user();
        $id = $this->store()->json('task.id');

        $this->putJson("/api/self-study/$id", ['title' => 'Learn Rust ownership', 'priority' => 'Low', 'category' => 'Reading', 'notes' => 'chapter 4'])
            ->assertOk()->assertJsonPath('task.title', 'Learn Rust ownership')->assertJsonPath('task.study_category', 'Reading')->assertJsonPath('task.id', $id);

        $moved = $this->putJson("/api/self-study/$id", ['start_time' => '17:00', 'end_time' => '18:30'])
            ->assertOk()->assertJsonPath('task.start_time', '17:00')->assertJsonPath('task.estimated_minutes', 90)->json('task');

        $this->assertSame('Rescheduled', CalendarEvent::findOrFail($id)->status);
        $this->assertSame('Learn Rust ownership', $moved['title']);                         // edits carried to the new record
        $this->assertSame('chapter 4', $moved['notes']);
        $this->assertSame(1, CalendarEvent::where('event_type', 'self_study')->where('status', 'Pending')->count());
    }

    public function test_deleting_a_completed_linked_task_reverses_its_progress(): void
    {
        [$exam, $lesson] = $this->exam($this->user());
        $id = $this->store(['exam_id' => $exam->id, 'lesson_id' => $lesson->id])->json('task.id');
        $this->postJson("/api/self-study/$id/complete")->assertOk();
        $this->assertSame(60, $lesson->refresh()->completed_minutes);

        $this->deleteJson("/api/self-study/$id")->assertOk();

        $this->assertSame(0, CalendarEvent::count());
        $this->assertSame(0, $lesson->refresh()->completed_minutes);
    }

    public function test_a_new_fixed_event_moves_an_incomplete_task_but_not_a_completed_one(): void
    {
        $this->user();
        $open = $this->store(['start_time' => '15:00', 'end_time' => '16:00'])->json('task.id');
        $done = $this->store(['title' => 'Done already', 'start_time' => '17:00', 'end_time' => '18:00'])->json('task.id');
        $this->postJson("/api/self-study/$done/complete")->assertOk();

        $this->postJson('/api/calendar/events', [
            'title' => 'Dentist', 'event_type' => 'dentist', 'start_at' => self::DAY.' 14:30', 'end_at' => self::DAY.' 18:30', 'conflict_action' => 'move',
        ])->assertCreated();

        $this->assertSame('Rescheduled', CalendarEvent::findOrFail($open)->status);       // moved, history kept
        $this->assertNotNull(CalendarEvent::findOrFail($open)->reschedule_reason);
        $this->assertSame('Completed', CalendarEvent::findOrFail($done)->status);         // completed work stays
        $this->assertSame(1, CalendarEvent::where('title', 'Learn Rust')->where('status', 'Pending')->count());
    }

    public function test_filters_sorting_upcoming_and_free_slots(): void
    {
        $this->user();
        $a = $this->store(['title' => 'A low', 'priority' => 'Low', 'start_time' => '09:00', 'end_time' => '10:00'])->json('task.id');
        $b = $this->store(['title' => 'B high', 'priority' => 'High', 'start_time' => '12:00', 'end_time' => '15:00', 'estimated_minutes' => 180])->json('task.id');
        $this->postJson("/api/self-study/$a/complete")->assertOk();

        $this->getJson('/api/self-study?status=Completed')->assertJsonCount(1, 'tasks')->assertJsonPath('tasks.0.id', $a);
        $this->getJson('/api/self-study?priority=High')->assertJsonCount(1, 'tasks')->assertJsonPath('tasks.0.id', $b);
        $this->getJson('/api/self-study?sort=duration')->assertJsonPath('tasks.0.id', $b);
        $this->getJson('/api/self-study?sort=priority')->assertJsonPath('tasks.0.id', $b);
        $this->getJson('/api/self-study?sort=recent')->assertJsonPath('tasks.0.id', $b);
        $this->getJson('/api/self-study?period=week')->assertJsonCount(2, 'tasks');         // 8 Dec is in the week of 7 Dec
        $this->getJson('/api/self-study?period=month')->assertJsonCount(2, 'tasks');
        $this->getJson('/api/self-study?status=Missed')->assertJsonCount(0, 'tasks');

        $this->getJson('/api/self-study/upcoming')->assertOk()->assertJsonCount(1, 'tasks')->assertJsonPath('tasks.0.id', $b);   // the completed one is not upcoming
        $this->getJson('/api/self-study/free-slots?date='.self::DAY)->assertOk()->assertJsonPath('free_slots.0.start_time', '04:00');
    }

    public function test_every_status_change_writes_a_progress_log(): void
    {
        $this->user();
        $id = $this->store()->json('task.id');

        $this->postJson("/api/self-study/$id/complete")->assertOk();
        $this->postJson("/api/self-study/$id/uncomplete")->assertOk();
        $this->postJson("/api/self-study/$id/miss")->assertOk();

        $this->assertSame(['task_completed', 'task_uncompleted', 'task_missed'], SelfStudyLog::where('calendar_event_id', $id)->orderBy('id')->pluck('action')->all());
    }
}
