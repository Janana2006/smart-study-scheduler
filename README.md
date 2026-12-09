# ExamTrack

A smart study-planning web app that turns exams, projects and self-study goals into a **conflict-free daily timetable**. ExamTrack generates study sessions, protects your sleep, works around lectures and fixed events, and automatically reschedules missed work, while showing live progress on a dashboard.

Built with a **Laravel REST API** (Sanctum token authentication, MySQL) and a **React + TypeScript** frontend.

---

## Features

### Exam preparation
- Create exams with a study window, final-revision days and a daily study limit
- Add lessons with priority and difficulty
- One-click **study plan generation** (45-90 min sessions, high priority first, final-revision period protected)
- Automatic revision sessions (same day, +2 days, +7 days) when a lesson is completed
- Mark sessions complete, missed or rescheduled, and see actual vs expected progress (Ahead / On Track / Behind)

### Project management
- Academic and personal projects with tasks, deadlines and priorities
- Automatic plan generation with protected *Final Review* and *Submission Prep* sessions
- Task actions: complete, uncomplete, miss, reschedule

### Self-study plans
- Goal-based plans with an end date, hours per day and lessons
- Sessions scheduled automatically and shown in the timetable and calendar

### Calendar and smart scheduling
- Weekly, daily and monthly calendar views with drag and drop
- Fixed events: lectures, appointments, jobs, meetings, unavailable time
- **Free-slot finder** and **daily workload** tracking (Balanced, Almost full, Full, Overloaded)
- **Conflict resolution**: postponed work is never deleted; the original row is kept as *Rescheduled* with the reason, and a linked new session is created
- **Protected sleep window** (default 00:00-04:00) enforced on every scheduling path
- Lock sessions so they are never moved automatically
- Automatic "missed" sweep and rebalance

### Dashboard
- Live clock, current status (Sleeping / In lecture / Working / Break / Free time) and countdown to the next event
- Today's timeline, upcoming deadlines, missed work and overall progress
- 12h / 24h clock format and timezone per user

> No demo data: there are no seeders. After migration the database is empty until you register and create content.

---

## Tech stack

| Layer | Technology |
|---|---|
| Backend | PHP 8.3+, Laravel 13, Laravel Sanctum |
| Database | MySQL 8 / MariaDB 10.6+ (SQLite in-memory for tests) |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS 4, React Router, Axios |
| Testing | PHPUnit (backend), Vitest + React Testing Library (frontend) |

---

## Project structure

```
exam-preparation/
├── backend/       Laravel API (controllers, models, services, migrations, tests)
├── frontend/      React + Vite + TypeScript app
├── scripts/       install-backend.sh (builds the Laravel skeleton if needed)
└── docs/          Design / scheduling notes
```

Core backend services live in `backend/app/Services`, including `TimetableGeneratorService`, `ProjectTimetableGeneratorService`, `FreeSlotFinderService`, `DailyWorkloadService`, `ConflictResolutionService` and `ProgressCalculationService`.

---

## Getting started

### Prerequisites
- PHP 8.3+ (with `pdo_mysql` and `pdo_sqlite`)
- Composer 2
- MySQL 8 (or MariaDB 10.6+)
- Node.js 18+

### 1. Clone
```bash
git clone https://github.com/janana2006/examtrack.git
cd examtrack
```

### 2. Backend
```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

Create the database:
```sql
CREATE DATABASE examtrack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Set `DB_DATABASE`, `DB_USERNAME` and `DB_PASSWORD` in `backend/.env`, then:
```bash
php artisan migrate
php artisan serve        # http://localhost:8000
```

> Do **not** run `db:seed`. `DatabaseSeeder` is intentionally empty.

### 3. Frontend
```bash
cd frontend
cp .env.example .env     # VITE_API_URL=http://localhost:8000/api
npm install
npm run dev              # http://localhost:5173
```

Open http://localhost:5173, register an account and create your first exam.

---

## Running tests

```bash
# Backend (in-memory SQLite, never touches MySQL)
cd backend
php artisan test

# Frontend
cd frontend
npm test
npm run build            # also type-checks
```

---

## API overview

All routes except register/login require `Authorization: Bearer <token>`.

| Area | Endpoints |
|---|---|
| Auth | `POST /api/register`, `POST /api/login`, `POST /api/logout`, `GET /api/user`, `PUT /api/user/settings` |
| Exams | `GET/POST /api/exams`, `GET/PUT/DELETE /api/exams/{exam}`, `POST /api/exams/{exam}/generate-study-plan`, `GET /api/exams/{exam}/progress` |
| Lessons | `GET/POST /api/exams/{exam}/lessons`, `GET/PUT/DELETE /api/lessons/{lesson}`, `POST /api/lessons/{lesson}/complete` |
| Study sessions | `POST /api/study-sessions/{id}/complete \| uncomplete \| miss \| reschedule \| lock \| unlock` |
| Projects | `GET/POST /api/projects`, `POST /api/projects/{project}/generate-plan`, tasks and sessions endpoints |
| Self-study | `/api/self-study`, `/api/self-study/plans` (+ lessons, generate, progress) |
| Calendar | `GET /api/calendar`, `/calendar/free-slots`, `/calendar/daily-workload`, `POST /api/calendar/events`, `POST /api/calendar/rebalance` |
| Timetable | `GET /api/timetable/day`, `POST /api/timetable/manual`, `POST /api/schedule/auto-miss` |
| Dashboard | `GET /api/dashboard`, `/dashboard/now`, `/dashboard/today`, `/dashboard/progress`, `/dashboard/deadlines`, `/dashboard/missed` |

Scheduling errors return JSON with a `code` (`sleep_time`, `slot_occupied`, `conflicts_found`, `overload_confirmation_required`, `no_free_slot`, ...) plus `conflicts`, `suggestions` and `workload`.

---

## Design notes

- **Authentication**: Sanctum personal access tokens. Only the token is stored client-side; a 401 clears it and returns the user to login.
- **Time handling**: times are stored as local wall-clock values in the user's timezone (default `Asia/Colombo`), so sleep windows and day boundaries are always correct for the user.
- **Progress**: `actual` = completed minutes / planned minutes; `expected` = elapsed share of the study window. A difference above 5 is *Ahead*, between -5 and 5 *On Track*, below -5 *Behind*.
- **Regeneration is safe**: only future *Pending* sessions are replaced; completed, locked, fixed and missed history is preserved.

---

## Known issues

Seven older backend tests compare JSON numbers using `assertSame(100.0, ...)` while the API returns `100`. They fail independently of recent changes (`ExamAndLessonTest`, `ProgressTest`, `ProjectProgressTest`, `ProjectTaskTest`, `StudySessionTest`).

---

## Author

**Janana Jayasuriya**: Higher Diploma in Software Engineering student ([@janana2006](https://github.com/janana2006))

## License

This project was built for academic and personal use. Add a license (e.g. MIT) before making it public if you want others to reuse it.
