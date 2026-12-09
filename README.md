# ExamTrack – Exam Preparation module

Laravel 11 REST API (Sanctum, MySQL) + React/Vite/TypeScript frontend.
**No demo data**: there are no seeders, no mock APIs and no localStorage data. After migration the database is empty; the app shows
"No exams yet" until you register and create an exam. Every dashboard number is calculated by `ProgressCalculationService`.

```
exam-preparation/
├── backend/     Laravel app files (models, controllers, services, migrations, tests)
├── frontend/    React + Vite + TypeScript app
├── scripts/install-backend.sh
└── README.md
```

## Requirements
PHP 8.2+ (with `pdo_mysql` and `pdo_sqlite`), Composer 2, MySQL 8 (or MariaDB 10.6+), Node 18+.

## 1. Install backend dependencies
`backend/` contains only the module's own files. This script downloads a fresh Laravel 11 skeleton around them
(never overwriting your files), installs Laravel Sanctum, publishes its migration and generates `APP_KEY`:

```bash
./scripts/install-backend.sh
```

## 2. Configure MySQL
```sql
CREATE DATABASE examtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```
Edit `backend/.env` (created from `.env.example`): `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`.

## 3. Run migrations
```bash
cd backend
php artisan migrate
```
Do **not** run `db:seed`; `DatabaseSeeder` is intentionally empty.

## 4. Run Laravel
```bash
php artisan serve        # http://localhost:8000
```

## 5. Configure VITE_API_URL
```bash
cd frontend
cp .env.example .env     # VITE_API_URL=http://localhost:8000/api
```

## 6. Run React
```bash
npm install
npm run dev              # http://localhost:5173
```

## 7. Backend tests
Tests use an in-memory SQLite database (Laravel 11's default `phpunit.xml`), so they never touch MySQL.
```bash
cd backend
php artisan test
```

## 8. Frontend tests
```bash
cd frontend
npm test
npm run build            # also type-checks
```

## 9. Verify the complete flow manually
1. Open http://localhost:5173 → you are redirected to **/login**. Click *Register*, create an account → lands on the dashboard showing **"No exams yet"**.
2. *Create your first exam*: name, subject, a future exam date, a study start date before it, final revision days (1–5), max hours/day.
3. On the **Lessons** tab add 3–4 lessons (mix priorities/difficulties, e.g. 120 min each). Progress card: Actual 0%, Expected = elapsed share of the window.
4. **Overview → Generate study plan.** Open **Study plan**: sessions are grouped by date, High priority first, Final Revision sessions only in the last N days before the exam. Click *Regenerate* again → no duplicates.
5. Tick a session → toast, lesson minutes and **Actual progress rise** (no page reload). Check `lessons.completed_minutes` in MySQL.
6. Untick it → progress **drops back**, `completed_at` is cleared.
7. Press **Miss** on another session → it moves to *Missed* (also listed on the Overview).
8. **Reschedule** it to a new date/time → status returns to *Pending* and it appears under the new date.
9. Try to reschedule to a past date or a date after the exam → validation error toast.
10. `SELECT * FROM progress_logs;` shows one row per action.

## API summary
| Area | Endpoints |
|---|---|
| Auth | `POST /api/register`, `POST /api/login`, `POST /api/logout`, `GET /api/user` |
| Exams | `GET/POST /api/exams`, `GET/PUT/DELETE /api/exams/{exam}`, `POST /api/exams/{exam}/generate-study-plan`, `GET /api/exams/{exam}/progress` |
| Lessons | `GET/POST /api/exams/{exam}/lessons`, `GET/PUT/DELETE /api/lessons/{lesson}`, `POST /api/lessons/{lesson}/complete` |
| Sessions | `GET /api/exams/{exam}/study-sessions`, `GET /api/exams/{exam}/today`, `POST /api/study-sessions/{id}/complete｜uncomplete｜miss｜reschedule` |

## Design notes / decisions
- **Auth**: Sanctum personal access tokens (Bearer). Only the token is kept in `localStorage`; it is never rendered. A 401 clears it and returns the user to login.
- **Plan generation** (`TimetableGeneratorService`): final revision days are `exam_date - N … exam_date - 1`; no normal sessions there or on exam day. Lessons ordered by priority, then difficulty, then your order; split into 45–90 min sessions; ~15% daily buffer is kept when everything fits and dropped only when it must be. Regeneration deletes only **future Pending** sessions; Completed/In Progress/Missed/Skipped stay. If work does not fit, the response has `overload_warning: true` with `remaining_minutes`.
- **Revisions**: when a lesson becomes Completed, Quick revision (same day), Revision 1 (+2 days), Revision 2 (+7 days) are created if they fit before the final revision period and under the daily maximum. Duplicates are prevented by title per lesson.
- **Minutes**: only `Study` and `Past Paper` sessions add to `lessons.completed_minutes`; revision sessions do not (otherwise a lesson would be "finished" by revising it). Completing a lesson manually marks its remaining pending study sessions `Skipped`.
- **Progress status** is `null` (shown as "No lessons yet") until the exam has lessons, instead of a misleading "Behind".
- `daily_max_study_hours` is capped at 12 so sessions fit within a day.

---

# Project Management module (academic / MSc projects)

A separate module next to Exams. It has its own tables (`projects`, `project_tasks`, `project_sessions`, `project_progress_logs`),
its own API (`routes/projects.php`, loaded from `routes/api.php`) and its own pages. Exam tables, routes and tests are untouched.
Like the exam module it has **no demo data**: after `php artisan migrate` there are no projects until a user creates one.

## Install the update
```bash
cd backend
php artisan migrate        # adds the 4 project tables (no new composer packages)
cd ../frontend
npm run dev                # no new npm packages
```

## Project API
| Area | Endpoints |
|---|---|
| Projects | `GET/POST /api/projects`, `GET/PUT/DELETE /api/projects/{project}`, `POST /api/projects/{project}/generate-plan`, `GET /api/projects/{project}/progress` |
| Tasks | `GET/POST /api/projects/{project}/tasks`, `GET/PUT/DELETE /api/project-tasks/{task}`, `POST /api/project-tasks/{task}/complete｜uncomplete｜miss｜reschedule` |
| Sessions | `GET /api/projects/{project}/sessions`, `GET /api/projects/{project}/today`, `POST /api/project-sessions/{session}/complete｜uncomplete` |

## Frontend routes
`/projects`, `/projects/new`, `/projects/:projectId` (overview), `/projects/:projectId/tasks`, `/projects/:projectId/calendar`,
`/projects/:projectId/settings`, plus `/all-tasks`. The header now has **Exams | Projects | All Tasks** tabs.

## Behaviour notes
- **Progress**: `actual = completed task minutes / estimated task minutes`, `expected = elapsed days / total days (start → deadline)`; difference > 5 Ahead, −5…5 On Track, < −5 Behind. Skipped tasks are excluded. Status is empty ("No tasks yet") until the project has tasks.
- **Plan generation** (`ProjectTimetableGeneratorService`): work is scheduled between today/start date and `deadline − final_review_days`; the last 1–3 days (`final_review_days`, default 2, an extra project field) are protected for *Final Review* sessions, with a *Submission Prep* session on the deadline day. Higher priority first, then larger tasks first, then earlier due date. Tasks are split into 45–90 min sessions, never above `daily_target_hours`, ~15% buffer kept when possible. Regenerating replaces only future *Pending* sessions (completed sessions are kept; no duplicates). If the work cannot fit, the response contains `overload_warning: true`.
- **Task actions**: *complete* sets all minutes and skips the task's pending sessions; *uncomplete* keeps only minutes backed by completed sessions and restores skipped future sessions; *miss* marks it Missed (excluded from progress completion and from re-planning until rescheduled); *reschedule* sets a new due date (not in the past, not after the deadline) and reopens the task.
- Completing/uncompleting a planned **session** (checkbox on the overview) adds/removes its minutes on the task, so progress rises step by step.
- **Tests**: `php artisan test` now also runs `ProjectTest`, `ProjectTaskTest`, `ProjectProgressTest`, `ProjectPlanTest`; `npm test` also runs the `project*.test` files.

---

# Calendar, fixed events, automatic postponement and live clock (update)

## Install the update

```bash
cd backend
composer install
php artisan migrate        # 4 new backward-compatible migrations (see below)
php artisan test

cd ../frontend
npm install
npm test
```

New migrations (existing data and routes are untouched):

| Migration | What it does |
|---|---|
| `2026_12_05_000001/2` | `study_sessions` / `project_sessions`: `is_fixed`, `is_locked`, `rescheduled_from_id`, `reschedule_reason`, `original_*`; new status **Rescheduled** |
| `2026_12_05_000003` | new `calendar_events` table (lectures, appointments, jobs, meetings, unavailable time, manual work) |
| `2026_12_05_000004` | `users`: `timezone` (Asia/Colombo), `clock_format` (24h), `daily_max_work_hours` (8), `sleep_start` (00:00), `sleep_end` (04:00) |

`2026_12_04_123138_create_personal_access_tokens_table` was an exact duplicate of `2026_12_03_093702_...` and made every fresh
`migrate` fail; it now skips itself when the table already exists.

## What was added

**Backend services** (`app/Services`)

- `FreeSlotFinderService` – free time per day: sleep window, lectures / appointments / jobs / meetings / unavailable time, exam times,
  pending + completed + locked sessions, manual work, breaks around everything, daily capacity, deadlines and protected final periods.
- `DailyWorkloadService` – `daily_available_minutes`, `daily_fixed_event_minutes`, `daily_planned_minutes`, `daily_free_minutes`,
  `daily_remaining_capacity`, `workload_percentage`, `daily_status` (Balanced ≤70 %, Almost full ≤90 %, Full ≤100 %, Overloaded).
- `ConflictResolutionService` – lecture / fixed-event conflicts, missed work, user reschedules and overloaded days. Postponed work is never
  deleted: the original row becomes **Rescheduled** (history, reason, original time kept), a new Pending row is linked through
  `rescheduled_from_id`, and a progress log entry is written. Completed, locked and fixed items are never moved automatically.
- `CalendarService`, `CalendarEventService` – the unified calendar payload and the add / edit rules for events.
- The exam and project timetable generators now place sessions through `FreeSlotFinderService`, so generated work never overlaps a lecture,
  another session (exam and project sessions share one timeline) or the sleep window.

**API** (all under `auth:sanctum`)

```
GET  /api/dashboard/now            GET  /api/calendar                 GET  /api/calendar/upcoming
GET  /api/calendar/free-slots      GET  /api/calendar/daily-workload
POST /api/calendar/events          PUT  /api/calendar/events/{event}  DELETE /api/calendar/events/{event}
POST /api/calendar/events/{event}/resolve-conflicts | lock | unlock
POST /api/calendar/rebalance
POST /api/study-sessions/{id}/reschedule | lock | unlock      POST /api/study-sessions/{id}/miss  (optional {"redistribute": true})
POST /api/project-sessions/{id}/reschedule | lock | unlock
PUT  /api/user/settings            (timezone, clock_format, daily_max_work_hours, sleep_start, sleep_end)
```

Scheduling errors are JSON with a `code` (`sleep_time`, `slot_occupied`, `conflicts_found`, `overload_confirmation_required`,
`locked_confirmation_required`, `fixed_move_confirmation_required`, `no_free_slot`) plus `conflicts` / `suggestions` / `workload`.

**Frontend**

- `/dashboard` – **live time header** at the very top: live clock (seconds), date, timezone, current status (Sleeping / In lecture /
  Fixed event / Working / Break / Free time), countdown to the next event, today's workload and a day timeline with a moving "now" marker.
  The clock keeps working if the schedule API fails.
- Compact **navbar clock** on every other page, and a 12-hour / 24-hour toggle (Calendar toolbar and `/settings`), saved per user.
- `/calendar` – weekly, daily and monthly views, sleep blocks, free time, fixed vs flexible styling, colours per type, conflict markers,
  filters, upcoming work, daily workload, drag and drop (sleep time, fixed events, other sessions and deadlines are refused; overload and
  locked work ask for confirmation), click an empty slot to add, conflict / reschedule-summary modals.
- `/settings` – clock format, timezone, sleep window, maximum planned work per day.

## Strict sleep rule (00:00–04:00)

- Sleep is protected on every path: generated timetables, free-slot search, postponement, rebalancing, manual tasks, fixed-at-a-time tasks,
  drag and drop, and editing a saved event. No exam work, project work, revision, lecture review, past paper or other task can start
  before 04:00 or run past 00:00. A last-line guard in `ConflictResolutionService` also refuses any write that touches the sleep window.
- Lecture-free days offer exactly 04:00–00:00, minus fixed events, breaks, the daily maximum and the day's workload.
- `24:00` is accepted as an end time (midnight, end of the work day); an end such as 00:30 is rejected.
- Fixed commitments that are not work (job shifts, unavailable time) can still be saved at any hour; they are never work tasks.
- The window can be changed in Settings (default 00:00–04:00).

## Behaviour notes

- Times are stored as local wall-clock values in the user's timezone (like the existing session columns), not UTC. The sleep window and
  day boundaries are therefore always correct for the user.
- Superseded (**Rescheduled**) sessions are hidden from the exam / project session lists and from progress totals, but stay in the
  database and in the calendar (light orange, dashed) with their reason.
- The existing "Miss" buttons behave as before. "Mark missed & redistribute" (calendar) and "Rebalance" move missed work to free slots.
- Exam dates and project deadlines appear as fixed items in the calendar; they are changed in the exam / project settings.

## Known pre-existing issue

Seven older backend tests compare JSON numbers with `assertSame(100.0, …)` while the API returns `100`. They fail with or without this
update (`ExamAndLessonTest`, `ProgressTest`, `ProjectProgressTest`, `ProjectTaskTest` ×3, `StudySessionTest`). Everything else passes.
