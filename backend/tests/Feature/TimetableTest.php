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

/** The Timetable and the Calendar are two views of the same database records. */
class TimetableTest extends TestCase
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

    private function exam(User $user): array
    {
        $exam = $this->makeExam($user, ['exam_date' => '2027-01-30', 'study_start_date' => self::TODAY]);
        $lesson = $this->makeLesson($exam, ['title' => 'SQL', 'estimated_minutes' => 120]);
        $session = $this->makeSession($exam, $lesson, ['scheduled_date' => self::DAY, 'start_time' => '09:00:00', 'end_time' => '10:00:00']);

        return [$exam, $lesson, $session];
    }

    private function calendarItem(string $id): ?array
    {
        $events = $this->getJson('/api/calendar?start='.self::DAY.'&end='.self::DAY)->assertOk()->json('events');

        return collect($events)->firstWhere('id', $id);
    }

    private function timetableEntry(string $id): ?array
    {
        $entries = $this->getJson('/api/timetable/day?date='.self::DAY)->assertOk()->json('entries');

        return collect($entries)->firstWhere('id', $id);
    }

    private function manual(array $extra = []): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/timetable/manual', array_merge([
            'title' => 'Extra practice', 'date' => self::DAY, 'start_time' => '15:00', 'end_time' => '16:00', 'event_type' => 'study',
        ], $extra));
    }

    public function test_the_day_shows_auto_manual_and_fixed_entries_and_the_protected_sleep(): void
    {
        $user = $this->user();
        [, , $session] = $this->exam($user);
        $project = $this->makeProject($user, ['start_date' => self::TODAY, 'deadline' => '2027-01-30']);
        $projectSession = $this->makeProjectSession($project, $this->makeTask($project), ['scheduled_date' => self::DAY, 'start_time' => '11:00:00', 'end_time' => '12:00:00']);
        $this->manual()->assertCreated();
        $this->postJson('/api/calendar/events', [
            'title' => 'Database lecture', 'event_type' => 'lecture', 'start_at' => self::DAY.' 19:00', 'end_at' => self::DAY.' 21:00', 'conflict_action' => 'move',
        ])->assertCreated();

        $day = $this->getJson('/api/timetable/day?date='.self::DAY)->assertOk();

        $origins = collect($day->json('entries'))->pluck('origin', 'title');
        $this->assertSame('AUTO', $this->timetableEntry('study-'.$session->id)['origin']);
        $this->assertSame('AUTO', $this->timetableEntry('project-'.$projectSession->id)['origin']);
        $this->assertSame('MANUAL', $origins['Extra practice']);
        $this->assertSame('FIXED', $origins['Database lecture']);
        $day->assertJsonPath('sleep_blocks.0.start_time', '00:00')->assertJsonPath('sleep_blocks.0.end_time', '04:00')
            ->assertJsonPath('summary.auto', 2)->assertJsonPath('summary.manual', 1)->assertJsonPath('summary.fixed', 1);
    }

    public function test_a_manual_task_is_saved_once_and_shows_in_the_calendar_too(): void
    {
        $this->user();

        $res = $this->manual()->assertCreated()->assertJsonPath('entry.origin', 'MANUAL');
        $id = $res->json('entry.id');

        $this->assertSame(1, CalendarEvent::count());          // one record, no copy for the timetable
        $item = $this->calendarItem($id);
        $this->assertSame('Extra practice', $item['title']);
        $this->assertSame('15:00', $item['start_time']);
        $this->assertSame('16:00', $item['end_time']);
        $this->assertSame('calendar_event', $item['source']);
    }

    public function test_a_lecture_added_in_the_calendar_shows_as_fixed_and_blocks_manual_tasks(): void
    {
        $this->user();
        $lecture = $this->postJson('/api/calendar/events', [
            'title' => 'Database lecture', 'event_type' => 'lecture', 'start_at' => self::DAY.' 19:00', 'end_at' => self::DAY.' 21:00', 'conflict_action' => 'move',
        ])->assertCreated();

        $this->assertSame('FIXED', $this->timetableEntry('event-'.$lecture->json('event.source_id'))['origin']);

        $this->manual(['start_time' => '20:00', 'end_time' => '21:00'])
            ->assertStatus(422)->assertJsonPath('code', 'slot_occupied');
        $this->assertSame(1, CalendarEvent::count());          // the refused task was not saved
    }

    public function test_a_manual_task_cannot_be_added_in_the_past_or_in_sleep_time(): void
    {
        $this->user();

        $this->manual(['date' => self::TODAY, 'start_time' => '05:00', 'end_time' => '05:30'])->assertStatus(422);
        $this->manual(['start_time' => '01:00', 'end_time' => '02:00'])->assertStatus(422)->assertJsonPath('code', 'sleep_time');
        $this->assertSame(0, CalendarEvent::count());
    }

    public function test_completing_a_generated_session_updates_the_same_record_and_the_exam_progress(): void
    {
        $user = $this->user();
        [$exam, $lesson, $session] = $this->exam($user);
        $id = 'study-'.$session->id;

        $this->postJson("/api/timetable/$id/complete")->assertOk()
            ->assertJsonPath('entry.status', 'Completed')->assertJsonPath('progress.type', 'exam')->assertJsonPath('progress.id', $exam->id);

        $this->assertSame('Completed', $session->refresh()->status);
        $this->assertSame(60, $lesson->refresh()->completed_minutes);
        $this->assertSame('Completed', $this->calendarItem($id)['status']);   // the Calendar shows the same state
        $this->assertSame(1, StudySession::count());

        $this->postJson("/api/timetable/$id/complete")->assertOk();           // idempotent: minutes are not added twice
        $this->assertSame(60, $lesson->refresh()->completed_minutes);

        $this->postJson("/api/timetable/$id/uncomplete")->assertOk()->assertJsonPath('entry.status', 'Pending');
        $this->assertSame(0, $lesson->refresh()->completed_minutes);
    }

    public function test_completing_a_project_session_updates_the_task(): void
    {
        $user = $this->user();
        $project = $this->makeProject($user, ['start_date' => self::TODAY, 'deadline' => '2027-01-30']);
        $task = $this->makeTask($project, ['estimated_minutes' => 120]);
        $session = $this->makeProjectSession($project, $task, ['scheduled_date' => self::DAY]);

        $this->postJson('/api/timetable/project-'.$session->id.'/complete')->assertOk()->assertJsonPath('progress.type', 'project');

        $this->assertSame(60, $task->refresh()->completed_minutes);
        $this->assertSame('Completed', $this->calendarItem('project-'.$session->id)['status']);
        $this->assertSame(1, ProjectSession::count());
    }

    public function test_a_linked_manual_task_moves_progress_from_the_timetable_and_from_the_calendar(): void
    {
        $user = $this->user();
        [$exam, $lesson] = $this->exam($user);

        $res = $this->manual(['source_type' => 'exam', 'source_id' => $exam->id, 'lesson_id' => $lesson->id])->assertCreated();
        $id = $res->json('entry.id');
        $eventId = (int) substr($id, 6);
        $this->assertSame($lesson->id, $this->calendarItem($id)['lesson']['id']);

        // complete in the Timetable
        $this->postJson("/api/timetable/$id/complete")->assertOk()->assertJsonPath('progress.type', 'exam');
        $this->assertSame(60, $lesson->refresh()->completed_minutes);
        $this->assertSame('Completed', $this->calendarItem($id)['status']);

        // undo in the Timetable, then complete in the Calendar: same record, same progress
        $this->postJson("/api/timetable/$id/uncomplete")->assertOk();
        $this->assertSame(0, $lesson->refresh()->completed_minutes);

        $this->putJson("/api/calendar/events/$eventId", ['status' => 'Completed'])->assertOk();
        $this->assertSame(60, $lesson->refresh()->completed_minutes);
        $this->assertSame('Completed', $this->timetableEntry($id)['status']);
        $this->assertSame(1, CalendarEvent::count());
    }

    public function test_self_study_is_the_default_manual_type_and_only_moves_progress_when_linked(): void
    {
        $user = $this->user();
        [$exam, $lesson] = $this->exam($user);

        $plain = $this->postJson('/api/timetable/manual', ['title' => 'Read notes', 'date' => self::DAY, 'start_time' => '13:00', 'end_time' => '14:00'])
            ->assertCreated()->assertJsonPath('entry.event_type', 'self_study')->assertJsonPath('entry.category', 'self_study')->json('entry.id');

        $this->postJson("/api/timetable/$plain/complete")->assertOk()->assertJsonPath('progress', null);
        $this->assertSame(0, $lesson->refresh()->completed_minutes);        // not linked: no exam progress

        $linked = $this->manual(['event_type' => 'self_study', 'source_type' => 'exam', 'source_id' => $exam->id, 'lesson_id' => $lesson->id, 'start_time' => '17:00', 'end_time' => '18:00'])
            ->assertCreated()->json('entry.id');

        $this->postJson("/api/timetable/$linked/complete")->assertOk()->assertJsonPath('progress.type', 'exam');
        $this->assertSame(60, $lesson->refresh()->completed_minutes);       // linked: the lesson moves
    }

    public function test_missing_and_rescheduling_keep_history_without_duplicates(): void
    {
        $user = $this->user();
        [, , $session] = $this->exam($user);
        $id = 'study-'.$session->id;

        $this->postJson("/api/timetable/$id/miss")->assertOk()->assertJsonPath('entry.status', 'Missed');

        $res = $this->postJson("/api/timetable/$id/reschedule", ['scheduled_date' => '2026-12-09', 'start_time' => '14:00', 'end_time' => '15:00'])
            ->assertOk()->assertJsonPath('entry.status', 'Pending')->assertJsonPath('entry.start_time', '14:00');

        $this->assertSame('Rescheduled', $session->refresh()->status);        // history kept
        $this->assertSame(1, StudySession::where('status', 'Pending')->count());
        $this->assertNotSame($id, $res->json('entry.id'));
    }

    public function test_a_manual_task_can_be_edited_and_rescheduled(): void
    {
        $this->user();
        $id = $this->manual()->assertCreated()->json('entry.id');

        $this->putJson("/api/timetable/$id", ['title' => 'Renamed', 'priority' => 'High'])->assertOk()->assertJsonPath('entry.title', 'Renamed');
        $this->assertSame('High', $this->calendarItem($id)['priority']);

        $new = $this->postJson("/api/timetable/$id/reschedule", ['scheduled_date' => self::DAY, 'start_time' => '17:00', 'end_time' => '18:00'])
            ->assertOk()->assertJsonPath('entry.start_time', '17:00');
        $this->assertNotNull($this->calendarItem($new->json('entry.id')));
    }

    public function test_other_users_entries_and_exam_dates_are_not_available(): void
    {
        $owner = $this->makeUser();
        [, , $session] = $this->exam($owner);
        $this->user();

        $this->postJson('/api/timetable/study-'.$session->id.'/complete')->assertForbidden();
        $this->postJson('/api/timetable/exam-1/complete')->assertStatus(422);
        $this->postJson('/api/timetable/nonsense/complete')->assertNotFound();
        $this->assertSame('Pending', $session->refresh()->status);
    }
}
