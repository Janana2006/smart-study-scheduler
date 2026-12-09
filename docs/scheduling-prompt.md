Update the existing ExamTrack application with advanced Calendar, Lecture Conflict Handling, Fixed Events, Flexible Availability, Automatic Postponement, Balanced Timetable Scheduling, and a Dashboard live time header.

The application already has:
- Exam module
- Project module
- Laravel backend
- MySQL database
- React frontend
- Authentication
- Exam lessons and study sessions
- Project tasks and project sessions
- Progress calculations
- Calendar
- Lecture management
- Availability settings
- Dashboard

Do not break any existing functionality.

==================================================
DASHBOARD LIVE TIME HEADER (NEW)
==================================================

At the very top of the Dashboard page, above all other cards and widgets, show a Live Time Header.

It must show:

- Current time (HH:mm:ss), updating every second
- Current date (for example: Saturday, 5 December 2026)
- Timezone label (default: Asia/Colombo, taken from the user's settings or the browser)
- Current status badge, based on the user's calendar:
  - "Sleeping" when the time is between 00:00 and 04:00
  - "In lecture: <lecture title>" when a lecture is happening now
  - "Fixed event: <title>" when another fixed event is happening now
  - "Working: <session title>" when a study/project session is happening now
  - "Break" when a break is happening now
  - "Free time" when nothing is scheduled now
- Time until the next event (countdown), with its title, type, and start time
- Today's workload summary:
  - planned minutes
  - completed minutes
  - remaining minutes
  - daily_status (Balanced / Almost full / Full / Overloaded)
- A small day timeline bar (00:00–24:00) with:
  - sleep block shown in dark gray
  - fixed events and lectures shown in their colors
  - work sessions shown in their colors
  - a "now" marker that moves in real time

Behavior rules:

- Use a single timer (setInterval or requestAnimationFrame) and clean it up on unmount.
- The time must use the user's timezone, not the server's, and must stay correct after the tab is inactive (recalculate from Date.now(), never by incrementing a counter).
- When the current event changes (for example a lecture starts or ends), the status badge and countdown must update automatically without a page refresh.
- The header must be responsive and must not cause layout shift every second (use tabular numbers / fixed width for digits).
- If the calendar API fails, still show the clock and date, and show a small "Schedule unavailable" message instead of crashing.
- Show no demo or mock data in the header.
- Refresh the status data from the API when:
  - the page loads
  - an event or session is created, moved, completed, or deleted
  - every 60 seconds as a safety refresh

GLOBAL CLOCK (all pages):

- Besides the large Dashboard header, show a compact live clock (time + short date) in the top navbar on every authenticated page (Dashboard, Exams, Projects, Calendar, Lectures, Settings), so the clock is always visible.
- On the Dashboard, the large Live Time Header is the main clock; the compact navbar clock may be hidden there to avoid duplication.
- Both clocks must share one hook (useCurrentTime) and one timezone source so they never show different times.
- The clock must be readable on mobile (compact format, e.g. "14:32 • Sat 5 Dec").
- Add a 12-hour / 24-hour toggle in Settings, saved per user, default 24-hour.

Add API endpoint:

GET /api/dashboard/now

Response must include:
- server_time (ISO 8601, with timezone)
- timezone
- current_event (nullable)
- next_event (nullable, with seconds_until_start)
- is_sleep_time (boolean)
- today_workload (planned, completed, remaining, free, capacity, workload_percentage, daily_status)

Add frontend components:
- DashboardLiveTimeHeader
- LiveClock
- CurrentStatusBadge
- NextEventCountdown
- TodayWorkloadMini
- DayTimelineBar
- NavbarClock (compact clock for the top navbar)
- useCurrentTime (shared hook for time, date, and timezone)
- ClockFormatToggle (12h / 24h setting)

==================================================
IMPORTANT SCHEDULING RULES
==================================================

STRICT SLEEP RULE: 00:00-04:00 is protected sleep time. No exam work, project work, revision, lecture review, past paper, or any other task
may be scheduled during this period, on any code path (generation, postponement, rebalancing, manual tasks, fixed-time tasks, drag and drop,
editing). On lecture-free days work may be scheduled only between 04:00 and 00:00, subject to fixed events, breaks, daily limits and a
balanced workload.

The user sleeps every day from:

00:00 to 04:00

No exam work, project work, revision, lecture review, past paper, or other task may be scheduled during this sleep period.

The standard available working period is:

04:00 to 00:00

However, the exact availability depends on whether the day contains a lecture or another fixed event.

==================================================
DAYS WITHOUT LECTURES
==================================================

On a day without lectures, the user can work at any available time between:

04:00 and 00:00

The system may schedule:
- Exam study
- Exam revision
- Past papers
- Project work
- Project revision
- Lecture review
- Other planned tasks

The system must still:
- Protect 00:00–04:00 sleep time.
- Respect the user's daily maximum work hours.
- Add breaks between sessions.
- Avoid scheduling all work continuously.
- Distribute work across the day.
- Avoid overlapping sessions.
- Avoid excessive workload.
- Protect final revision and final review days.

Example day without a lecture:

04:00–05:00 Exam study
05:00–05:15 Break
05:15–06:15 Exam study
06:15–07:00 Break
07:00–08:30 Project work
08:30–09:30 Break
09:30–10:30 Exam revision
10:30–19:00 Free/unplanned time
19:00–20:00 Past paper
20:00–20:15 Break
20:15–21:15 Project work
21:15–22:00 Revision
22:00–00:00 Free time

Do not automatically fill every minute from 04:00 to 00:00. Use the user's daily maximum hours and balance the workload.

==================================================
DAYS WITH LECTURES
==================================================

Lecture time is a fixed event.

For example:

Lecture:
19:00–21:00

The system must reserve that time and must never schedule another work session during the lecture.

If a previously scheduled work session overlaps a newly created lecture:

1. Keep the lecture.
2. Mark the lecture as a fixed event.
3. Find the remaining minutes of the overlapping work session.
4. Move the unfinished work to the next available slot.
5. Preserve completed sessions.
6. Do not delete the work.
7. Show a notification:
   "This work was moved because a lecture was scheduled at that time."

Example:

Original:
19:00–20:00 SQL study

New lecture:
19:00–21:00 Database lecture

Updated schedule:
19:00–21:00 Database lecture
21:00–22:00 SQL study, if available
or
Next available free slot on the same day
or
Next available day before the deadline

If there is no free time on the same day:
- Move the work to the next available day.
- Show the moved date and time.
- Show an overload warning if the deadline becomes difficult to meet.

==================================================
LECTURE DAY WORK RULES
==================================================

A lecture day is not completely blocked.

The system may schedule work:
- Before the lecture
- After the lecture
- During other free time on that day

But the system must:
- Never overlap the lecture.
- Never overlap another fixed event.
- Never exceed daily maximum hours.
- Keep breaks around the lecture.
- Avoid placing a heavy workload immediately before or after a long lecture.
- Reduce the normal work target if the lecture takes a large portion of the day.

Example:

04:00–05:00 Exam study
05:00–05:15 Break
05:15–06:15 Revision
19:00–21:00 Lecture
21:15–22:00 Lecture review
22:00–23:00 Light project work
23:00–00:00 Free time

==================================================
FIXED EVENTS AND OCCUPIED TIME
==================================================

The following are fixed events:

- Lectures
- Exam dates
- Project deadlines
- Dentist appointments
- Job shifts
- User-created unavailable events
- Manually locked calendar events
- Meetings
- Other fixed commitments

A fixed event occupies its date and time.

No generated task may overlap a fixed event.

Add an `is_fixed` or `event_type` field to calendar events where needed.

Event types:

- lecture
- exam
- project_deadline
- dentist
- job
- unavailable
- meeting
- study
- revision
- project_work
- past_paper
- final_revision
- final_review

Fixed event behavior:

- Fixed events cannot be automatically moved.
- Generated tasks can be moved.
- Completed tasks cannot be moved automatically.
- Manual user-created work can be marked as locked.
- Locked work must not be moved without confirmation.

==================================================
ADDING A NEW FIXED EVENT
==================================================

When the user adds an event from the Calendar:

1. Ask whether the event is fixed.
2. If it is a lecture, dentist appointment, job shift, meeting, or unavailable period, mark it fixed automatically.
3. Check for existing generated tasks during that time.
4. Show all conflicts before saving.
5. Ask:

"This event conflicts with existing work. Move the affected work automatically?"

Options:
- Move affected work
- Keep the conflict and let me decide
- Cancel

If the user selects "Move affected work":

- Save the fixed event.
- Keep the fixed event in the selected time.
- Move all conflicting incomplete generated work.
- Preserve completed work.
- Find the next free time slot.
- Respect deadlines and priorities.
- Show a summary of moved tasks.

Example summary:

"2 sessions were moved:
- SQL Queries → January 27, 04:00–05:00
- Literature Review → January 27, 20:00–21:00"

==================================================
ADDING A NEW WORK TASK
==================================================

When the user adds a new work task manually:

1. Ask for task title.
2. Ask for task type:
   - Exam study
   - Revision
   - Past paper
   - Project work
   - Project review
3. Ask for estimated duration.
4. Ask for priority.
5. Ask for due date, optional.
6. Ask whether it must be fixed at the selected date/time.
7. If it is not fixed, automatically find a free slot.
8. If the selected slot is occupied, do not create an overlap.
9. Show the next available slots.
10. Allow the user to select a slot or let the system schedule automatically.

If the selected time is occupied, show:

"This time is already occupied by another event. Choose another time or let the system find the next available slot."

Suggested available slots:

- Same day before the fixed event
- Same day after the fixed event
- Next available day
- Earlier free slot before the due date

==================================================
AUTOMATIC POSTPONEMENT
==================================================

Create a dedicated service:

App\Services\ConflictResolutionService

This service must handle:

- Lecture conflicts
- New fixed events
- Dentist appointments
- Job shifts
- Meetings
- User-created unavailable events
- Manual calendar events
- Missed work
- Rescheduled work
- Overloaded days

When a generated session must be postponed:

1. Calculate remaining minutes.
2. Keep the original session history.
3. Mark the original session as Rescheduled or Superseded.
4. Create a new pending session at the new time.
5. Link the new session to the original session.
6. Preserve the same exam, project, lesson, or task.
7. Add a progress log.
8. Show the reason:
   - Lecture conflict
   - Fixed event conflict
   - Missed task
   - User rescheduled
   - Overloaded day

Never silently delete postponed work.

==================================================
FREE SLOT CALCULATION
==================================================

Create:

App\Services\FreeSlotFinderService

The service must find free slots by checking:

- Sleep period: 00:00–04:00
- Fixed lectures
- Dentist appointments
- Job shifts
- Meetings
- Unavailable events
- Existing study sessions
- Existing project sessions
- Completed sessions
- Locked sessions
- Daily maximum hours
- Morning and night workload
- Exam dates
- Project deadlines
- Task due dates
- Final revision periods
- Final review periods

For lecture-free days:
- Search all free time from 04:00 to 00:00.

For lecture days:
- Search all free time from 04:00 to 00:00 while skipping lectures and fixed events.

Never return a slot that:
- Overlaps another event.
- Falls during 00:00–04:00.
- Falls after the exam date.
- Falls after the project deadline.
- Violates a task due date.
- Exceeds daily work capacity.
- Starts in the past (earlier than the current time), when scheduling for today.

==================================================
BALANCED DAILY WORKLOAD
==================================================

Do not put all work on one day.

Calculate:

daily_available_minutes
daily_fixed_event_minutes
daily_planned_minutes
daily_free_minutes
daily_remaining_capacity
workload_percentage
daily_status

Daily status:

Balanced:
- Planned work is at or below 70% of available free capacity.

Almost full:
- Planned work is above 70% and at or below 90%.

Full:
- Planned work is above 90% and at or below 100%.

Overloaded:
- Planned work is above available capacity.

If the day is overloaded:

1. Keep fixed events.
2. Keep completed work.
3. Keep locked work.
4. Move lower-priority future incomplete sessions.
5. Move flexible tasks before urgent tasks.
6. Move tasks to the next available free day.
7. Respect due dates and deadlines.
8. Show which tasks were moved.
9. Show an overload warning if work still cannot fit.

Warning message:

"This day is overloaded. Flexible work has been moved to the next available slots."

If there is not enough time before the deadline:

"Your remaining work cannot fit into the available time before the deadline."

Also show:
- Remaining work minutes
- Available minutes
- Required additional minutes per day
- Affected exam or project

==================================================
WORK DISTRIBUTION RULES
==================================================

The timetable must spread work across multiple days.

Use this priority order:

1. Fixed events
2. Exam dates and project deadlines
3. Task due dates
4. High-priority work
5. Medium-priority work
6. Low-priority work
7. Revision sessions
8. Flexible optional work

The system must not:
- Put all work on the first available day.
- Leave later free days empty if work can be balanced.
- Put a long continuous workload on one day.
- Schedule work during sleep.
- Schedule two tasks at the same time.
- Move completed tasks automatically.
- Move fixed events automatically.

==================================================
CALENDAR DISPLAY
==================================================

The Calendar page must show:

- Fixed events
- Flexible generated work
- Completed work
- Pending work
- Missed work
- Rescheduled work
- Sleep block
- Free time
- Upcoming work
- Daily workload
- Current time indicator (a "now" line on Weekly and Daily views, using the same live time source as the Dashboard header)

Each event must show:

- Title
- Date
- Start time
- End time
- Event type
- Fixed or flexible
- Related exam/project
- Related lesson/task
- Status
- Priority
- Reason if rescheduled

Calendar colors:

- Lecture: Orange
- Exam study: Blue
- Exam revision: Purple
- Project work: Green
- Project review: Dark green
- Past paper: Yellow
- Fixed appointment: Red
- Unavailable: Gray
- Sleep: Dark gray
- Completed: Faded version of its category color
- Rescheduled: Light orange or light red

==================================================
CALENDAR INTERACTIONS
==================================================

When the user clicks an empty time slot:

Show:

- Add fixed event
- Add lecture
- Add exam study
- Add project work
- Add revision
- Add past paper
- Add unavailable time

When the user drags a flexible task:

- Check the new time.
- Reject sleep time.
- Reject fixed event overlap.
- Reject another session overlap.
- Reject deadline overflow.
- Check daily capacity.
- Ask for confirmation if moving creates overload.
- Save the new time through the API.

When the user drags a fixed event:

- Do not move automatically.
- Ask for confirmation.
- Show affected tasks.
- Offer to move affected flexible tasks instead.

==================================================
DATABASE CHANGES
==================================================

Add fields where necessary:

calendar_events:
- id
- user_id
- event_type
- title
- start_at
- end_at
- is_fixed
- is_locked
- source_type
- source_id
- status
- priority
- notes
- created_at
- updated_at

For existing study_sessions and project_sessions, add where necessary:

- is_fixed default false
- is_locked default false
- rescheduled_from_id nullable
- reschedule_reason nullable
- original_scheduled_date nullable
- original_start_time nullable
- original_end_time nullable

Store all datetimes in UTC and convert to the user's timezone (default Asia/Colombo) for display and for the sleep-period (00:00–04:00) and daily-boundary calculations.

Do not break existing data or routes. Use backward-compatible migrations.

==================================================
API ENDPOINTS
==================================================

Add or update:

GET  /api/dashboard/now
GET  /api/calendar
GET  /api/calendar/upcoming
GET  /api/calendar/free-slots
GET  /api/calendar/daily-workload

POST /api/calendar/events
PUT  /api/calendar/events/{event}
DELETE /api/calendar/events/{event}

POST /api/calendar/events/{event}/resolve-conflicts
POST /api/calendar/events/{event}/lock
POST /api/calendar/events/{event}/unlock

POST /api/study-sessions/{session}/reschedule
POST /api/project-sessions/{session}/reschedule

POST /api/calendar/rebalance

Calendar query parameters:

- start
- end
- type
- status
- source_type
- exam_id
- project_id
- include_sleep
- include_free_slots
- include_fixed_events

==================================================
FRONTEND COMPONENTS
==================================================

Create or update:

- DashboardPage (add the live time header at the top)
- DashboardLiveTimeHeader
- LiveClock
- CurrentStatusBadge
- NextEventCountdown
- TodayWorkloadMini
- DayTimelineBar
- CalendarPage
- CalendarToolbar
- CalendarFilters
- WeeklyCalendar
- MonthlyCalendar
- DailySchedule
- UpcomingWorkList
- CalendarEvent
- AddEventModal
- AddFixedEventModal
- LectureForm
- LectureDetailsModal
- FreeSlotPicker
- ConflictWarningModal
- ConflictResolutionModal
- RescheduleSummary
- DailyWorkloadSummary
- SleepBlock
- FixedEventBadge
- FlexibleEventBadge
- EventLegend

The Calendar must clearly distinguish:

- Fixed events
- Flexible generated work
- Completed work
- Rescheduled work
- Missed work
- Sleep time
- Free time

==================================================
USER EXPERIENCE PROCESS
==================================================

The full scheduling process must work as follows:

Step 1:
User creates an exam or project.

Step 2:
User adds lessons, model papers, or project tasks.

Step 3:
User sets sleep time:
00:00–04:00

Step 4:
User adds a lecture or fixed appointment.

Step 5:
The system checks whether existing work overlaps the new event.

Step 6:
If there is a conflict, show the conflict list.

Step 7:
User chooses:
- Move affected work
- Keep conflict for manual decision
- Cancel

Step 8:
If the user selects Move affected work, the system finds the next free slots.

Step 9:
The system preserves completed work and fixed events.

Step 10:
The system moves only flexible incomplete work.

Step 11:
The system shows a rescheduling summary.

Step 12:
When the user adds a new task, the system checks free slots.

Step 13:
If the selected time is occupied, the system refuses the overlap and suggests free times.

Step 14:
When the timetable is regenerated, the system balances work across all available days.

Step 15:
The system protects sleep time and deadlines.

Step 16:
The user sees the complete updated plan in Calendar and Upcoming Work.

Step 17:
The Dashboard live time header always shows the current time, the current status, the next event countdown, and today's workload, and updates automatically after every change in Steps 4–16.

==================================================
TESTING
==================================================

Backend tests:

1. Lecture is treated as a fixed event.
2. Fixed events cannot be automatically moved.
3. Generated sessions cannot overlap lectures.
4. Generated sessions cannot overlap fixed appointments.
5. Sleep time 00:00–04:00 is always blocked.
6. Lecture-free days can use free time from 04:00–00:00.
7. Lecture days can use free time before and after lectures.
8. A new lecture moves conflicting incomplete work.
9. Completed sessions are never moved automatically.
10. Locked sessions are never moved automatically.
11. Postponed sessions retain their original history.
12. Reschedule reason is stored.
13. New tasks use free slots.
14. Manual conflicts are rejected.
15. Free slots are returned correctly.
16. Daily workload is calculated correctly.
17. Overloaded days are rebalanced.
18. Work is distributed across multiple days.
19. No two sessions overlap.
20. Final revision days remain protected.
21. Project final review days remain protected.
22. Existing Exam tests pass.
23. Existing Project tests pass.
24. GET /api/dashboard/now returns server_time, timezone, current_event, next_event, is_sleep_time, and today_workload.
25. GET /api/dashboard/now returns is_sleep_time = true between 00:00 and 04:00 in the user's timezone.
26. GET /api/dashboard/now returns the lecture as current_event while a lecture is in progress.
27. GET /api/dashboard/now returns the correct next_event and seconds_until_start.
28. GET /api/dashboard/now only returns data for the authenticated user.

Frontend tests:

1. Fixed lecture event is visually different from flexible work.
2. Calendar shows lecture conflicts.
3. Conflict modal displays affected tasks.
4. Move affected work action works.
5. Cancel action preserves the old schedule.
6. Free slot suggestions render correctly.
7. Sleep block is visible.
8. Lecture-free day shows free work periods.
9. Lecture day shows work before and after lecture.
10. New task cannot be added over occupied time.
11. Dragging a task into sleep time is rejected.
12. Dragging a task over a fixed event is rejected.
13. Reschedule summary is shown.
14. Daily workload status is shown.
15. Overloaded day warning is shown.
16. Upcoming work updates after rescheduling.
17. No demo data or mock calendar events appear.
18. Existing frontend tests pass.
19. Dashboard shows the live time header at the very top.
20. Live clock updates every second (use fake timers).
21. Live clock shows the correct date and timezone.
22. Status badge shows "Sleeping" between 00:00 and 04:00.
23. Status badge shows the lecture title during a lecture.
24. Status badge shows "Free time" when nothing is scheduled.
25. Next event countdown shows the correct title and remaining time.
26. Header status and countdown update automatically when a lecture starts or ends.
27. Header updates after an event is created, moved, or deleted.
28. Header still shows the clock and date if the calendar API fails.
29. Timer is cleaned up when the Dashboard unmounts (no memory leak).
30. Today's workload mini summary shows the correct daily_status.
31. Day timeline bar shows the sleep block, fixed events, work sessions, and the moving "now" marker.
32. Compact navbar clock is visible on Exams, Projects, Calendar, Lectures, and Settings pages.
33. Navbar clock and Dashboard clock show the same time (shared useCurrentTime hook).
34. 12-hour / 24-hour toggle changes the format of all clocks and is saved per user.
35. Navbar clock is readable on a mobile viewport.

==================================================
FINAL ACCEPTANCE FLOW
==================================================

Verify this complete flow:

1. Register.
2. Login.
3. Open the Dashboard and confirm the live time header is at the top, showing the current time (updating every second), date, timezone, status, next event countdown, and today's workload.
4. Create an exam.
5. Add lessons/models.
6. Create a project.
7. Add project tasks.
8. Set sleep time to 00:00–04:00.
9. Generate an initial balanced timetable.
10. Confirm work is distributed across multiple days.
11. Confirm no work is scheduled during sleep.
12. Add a lecture at 19:00–21:00.
13. Confirm any overlapping flexible task is detected.
14. Choose "Move affected work".
15. Confirm the lecture remains fixed.
16. Confirm the affected task is moved to the next free slot.
17. Confirm completed work is not moved.
18. Add a dentist appointment at 05:00–06:00.
19. Confirm conflicting work is moved.
20. Add a new project task at an already occupied time.
21. Confirm the system rejects the overlap.
22. Confirm free alternative slots are suggested.
23. Add a new task without a fixed time.
24. Confirm the system schedules it into a free slot.
25. Drag a flexible task into sleep time.
26. Confirm the system rejects it.
27. Drag a flexible task over a lecture.
28. Confirm the system rejects it.
29. Miss a task.
30. Confirm the system redistributes the missed work.
31. Confirm the daily workload remains balanced.
32. Confirm final revision and project final review days remain protected.
33. Return to the Dashboard and confirm the live time header status, next event countdown, and today's workload reflect all the changes above.
34. Confirm all backend and frontend tests pass.
35. Confirm there is no demo data.
