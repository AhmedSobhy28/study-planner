# Study Planner

A study scheduling API. You add subjects and tasks, say how hard each task is and when it is due, and the
scheduler hands back dated study slots: which task, which day, which time, for how long. Graded reviews move
tasks along a spaced-repetition curve, so a topic you struggled with comes back tomorrow and one you know well
comes back in three weeks.

NestJS + PostgreSQL + Prisma, with an SM-2 scheduler that is plain TypeScript and testable on its own.

## Quick start

```bash
cp .env.example .env      # then change POSTGRES_PASSWORD and JWT_SECRET
docker compose up --build
```

The API waits for the database healthcheck, applies the Prisma migrations, and serves on
<http://localhost:3000>. Open <http://localhost:3000/docs> for the OpenAPI documentation, which is generated
from the controller decorators rather than written by hand.

Load the demo data (one account, three subjects, twenty tasks):

```bash
npm ci
npm run db:seed
```

| | |
| --- | --- |
| Demo account | `demo@studyp.local` / `demo1234` |
| Health | `GET /health` returns `{"status":"ok","database":"up"}` |
| Docs | `GET /docs`, JSON at `GET /docs-json` |

Running without Docker: point `DATABASE_URL` at any Postgres 14+ and run `npx prisma migrate deploy`, then
`npm run start:dev`.

## Live demo

<https://study-planner-mf7lfxxi4-cyber-sec.vercel.app/> serves the API and a one-page demo: it signs in with
the seeded account and shows today, the first day of the generated week.

## Deploy

The hosted demo runs on Vercel (the API, as one serverless function) with a Neon Postgres database. Nothing
in the repository is Vercel-specific except three small pieces:

- `api/index.ts` boots Nest behind an Express adapter once per container, so the app is not rebuilt on every
  request. It calls the same `configureApp` as `src/main.ts`, so validation and `/docs` behave on Vercel exactly
  as they do in Docker.
- `vercel.json` rewrites every path to that function, which is how `/docs` and the static demo page keep working.
- `npm run vercel-build` is the build command: `prisma generate && prisma migrate deploy && npm run db:seed`.

Environment variables:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Neon **pooled** connection string, ending in `sslmode=require` |
| `DIRECT_URL` | Neon **direct** connection string, used by `prisma migrate deploy` |
| `JWT_SECRET` | Any long random string |

The seed is idempotent for the demo account: it upserts `demo@studyp.local` and replaces that account's
subjects, tasks, reviews and slots. Every deploy therefore starts from the same demo week.

Two settings that are easy to miss when reproducing this: the deployment must be public (Vercel turns on
"Vercel Authentication" for new projects, which puts every URL behind a login), and the commit author email
must belong to the Vercel account, otherwise Vercel refuses to build the commit.

## Endpoints

| Method | Path | What it does |
| --- | --- | --- |
| `POST` | `/auth/register` | Create an account, returns a JWT |
| `POST` | `/auth/login` | Email + password → JWT |
| `GET` | `/auth/me` | The account behind the token |
| `GET` `POST` | `/subjects` | List and create subjects |
| `PATCH` `DELETE` | `/subjects/:id` | Rename, recolour, delete |
| `GET` `POST` | `/tasks` | List (active by default) and create tasks |
| `GET` `PATCH` `DELETE` | `/tasks/:id` | Read, edit, mark `DONE`, delete |
| `POST` | `/tasks/:taskId/reviews` | Grade a review (0–5), reschedules with SM-2 |
| `GET` | `/tasks/:taskId/reviews` | Review history for a task |
| `GET` | `/plan?from=&days=` | The plan for a date range, computed and not saved |
| `GET` | `/plan/today` | Today's slots |
| `POST` | `/plan/generate` | Regenerate and save the plan for a range |
| `POST` | `/plan/defer` | Pull a deferred task into today, or push it to tomorrow |
| `POST` | `/sessions` | Start a sitting on a task |
| `PATCH` | `/sessions/:id/end` | End it with the real minutes and `DONE` / `PARTIAL` / `SKIPPED` |
| `POST` | `/sessions/:id/grade` | Grade a finished sitting 0–5, which reschedules the task with SM-2 |
| `GET` | `/sessions` | Recent sittings |
| `POST` | `/tasks/quick-add` | One line of text in: title, deadline and estimate out |
| `POST` | `/tasks/parse-syllabus` | A pasted syllabus in: task rows out, nothing saved |
| `GET` | `/insights/weekly` | Minutes per subject, planned versus actual, per-day totals |

Every route except `/auth/register`, `/auth/login` and `/health` needs `Authorization: Bearer <token>`, and
every query is scoped to the token's user: another user's id comes back as a 404, not a 403, so ids do not leak.

## How the scheduler works

Three pure modules, no database access, each with its own tests:

- `src/scheduler/sm2.ts` — the spaced-repetition curve.
- `src/scheduler/scoring.ts` — how much a task deserves the next slot.
- `src/scheduler/planner.ts` — placing tasks into days and times.

### 1. Scoring

```
score = priorityWeight × deadlineWeight × difficultyWeight × dueBoost
```

| Term | Value |
| --- | --- |
| `priorityWeight` | `1 + (priority − 3) × 0.15`, priority clamped to 1–5. Normal priority scores 1.0, each step is worth 15% |
| `deadlineWeight` | no deadline `0.8`; overdue `3`; due today `2.2`; otherwise `max(1, 2 / (1 + daysLeft) + 1)` |
| `difficultyWeight` | `EASY 0.9`, `MEDIUM 1.0`, `HARD 1.15` |
| `dueBoost` | `1.3` when the spaced-repetition due date has arrived, otherwise `1` |

A task with no deadline deliberately scores below any dated task, so undated work fills what is left instead of
crowding out real deadlines.

### 2. Slot assignment

Tasks are ranked by score, then by the nearer deadline, then by id so the output is stable. Each task's
remaining minutes go into sessions of at most `maxSessionMinutes` (50), starting from `dayStartMinute` (09:00),
never overlapping a block already booked, with a `gapMinutes` (10) breather between sessions, and never more
than `dailyMinutes` (150) of study in a day. Anything that does not fit spills to the next day in the window.

### 3. Deferral rule

Work that scores below `deferralThreshold` (1.5) is held back until every task above the threshold has taken its
capacity, and then it may use at most `lowPriorityShare` (50%) of the minutes still free in the window. Whatever
still does not fit is returned in `deferred` with `NO_CAPACITY` or `LOW_PRIORITY_CAP` and its remaining minutes,
instead of being crammed into a day that is already full. A plan never silently drops work and never overbooks a
day.

### 4. Spaced repetition (SM-2)

```
easeFactor' = max(1.3, easeFactor + 0.1 − (5 − grade) × (0.08 + (5 − grade) × 0.02))
```

- Grade below 3 is a lapse: interval 1 day, repetitions back to 0.
- First pass: 1 day. Second: 6 days. Then `round(interval × easeFactor')`.
- Grade 4 leaves the ease factor unchanged, 5 raises it, 3 lowers it, and it never drops below 1.3.

### Worked example

A task: priority 4, difficulty `HARD`, deadline in 2 days, and its review is due today.

```
priorityWeight  = 1 + (4 − 3) × 0.15        = 1.15
deadlineWeight  = 2 / (1 + 2) + 1           = 1.67
difficultyWeight (HARD)                     = 1.15
dueBoost (review due)                       = 1.3
score = 1.15 × 1.67 × 1.15 × 1.3            = 2.87
```

It is estimated at 120 minutes, so with the defaults it lands on the first day as three sessions:

| Start | Minutes |
| --- | --- |
| 09:00 | 50 |
| 10:00 | 50 |
| 11:00 | 20 |

Raise the estimate to 200 minutes and the day holds 130 of them; the other 70 come back as
`{ reason: "NO_CAPACITY", remainingMinutes: 70 }` and move to the next day in the window.

## Sessions, deferral actions and insights

A plan is only half the loop; these are the endpoints for what happens around it.

- **A sitting.** `POST /sessions` opens one, `PATCH /sessions/:id/end` closes it with the minutes it really
  took. The outcome is derived unless the client sends one: `DONE` when the minutes met the plan, `PARTIAL`
  above zero, `SKIPPED` at zero. Only one session per task can be open at a time.
- **The grade.** `POST /sessions/:id/grade` takes 0–5 and runs the same SM-2 path as
  `POST /tasks/:taskId/reviews`, so the task's ease factor, interval and next due date all move. The session
  stores the grade and the id of the review it created, which is what keeps the review history and the sitting
  history telling the same story.
- **Deferral actions.** `POST /plan/defer` with `{ taskId, action: "today" | "tomorrow" }` removes that task's
  future sittings from the stored plan and re-places them in the target day using the planner's own limits
  (150 minutes a day, 50-minute sessions, 10-minute gaps). If the target day cannot hold the work it answers
  `409` with the minutes that did not fit and writes nothing, so a day is never silently overbooked.
- **Quick add.** `POST /tasks/quick-add` with `{"text": "read chapter 3 tomorrow 45m"}` returns the created
  task and what was parsed: title, deadline and estimate. It reads `45m`, `1.5h`, `2 hours`, `today`,
  `tomorrow`, `in 3 days` and weekday names, and whatever is left becomes the title. The subject is the one you
  pass, or your first subject.
- **Syllabus paste.** `POST /tasks/parse-syllabus` with `{"text": "..."}` reads the paste one piece of work
  per line and returns rows of `{subject, title, estimatedMinutes, deadline, assumedMinutes}` plus the lines it
  could not use in `skipped`. It recognises a subject as `[Networks] ...`, as a known subject name followed by
  `:` or a dash, or as a short `Name:` prefix; minutes as `45m`, `45 min`, `1.5h`; deadlines as
  `due 2026-12-20` or `due 20/12`. A line with no minutes is 30 and is flagged, section headings are reported
  as skipped, and duplicates are dropped. Nothing is written: the page shows the rows for correction and then
  creates the tasks through `POST /tasks`, creating any subject it does not know yet.
- **Insights.** `GET /insights/weekly?from=&days=` returns planned minutes per subject from the stored slots,
  actual minutes from finished sessions, per-day totals with sittings and outcome counts, and adherence
  (actual ÷ planned, `null` when nothing was planned). It is numbers only; no chart is served.

## Data model

`User` → `Subject` → `Task`, with `Review` rows and generated `StudySlot` rows hanging off the task. The SM-2
state (`easeFactor`, `intervalDays`, `repetitions`, `lastReviewedAt`, `dueAt`) lives on the task so a plan can be
built without replaying the whole history, and each review row keeps the before and after values so the history
can be replayed anyway. Migrations are in `prisma/migrations`; `prisma migrate deploy` applies them to an empty
database.

## Tests

```bash
npm test
```

93 tests: SM-2 (including the lapse path and the ease floor), scoring weights and their ordering, date
arithmetic across month and year boundaries, the planner (capacity, gaps, booked blocks, deferral, determinism),
and the services (auth hashing and duplicate emails, ownership checks, review rescheduling, plan generation)
the plan query DTO, which turns `?days=7` into the number 7, the placement rules behind deferral actions,
quick-add parsing, session start / end / grade including its refusal paths, and the insights arithmetic.
The API layer is tested through its services with a mocked Prisma client, so the suite runs without a database.

## CI

`.github/workflows/ci.yml` has two jobs on every push and pull request:

1. **check** — `npm ci`, `prisma generate`, lint, test, build.
2. **compose** — copies `.env.example` to `.env`, runs `docker compose up -d --build`, waits for `/health`,
   asserts the health check reports the database as up, seeds the demo data, logs in as the demo user, fetches
   `/plan/today` and `/subjects`, and checks that `/docs-json` documents the auth, task, review and plan routes.
   This is the job that proves a clean checkout comes up with one command.

## Project layout

```
src/
  auth/        register, login, JWT strategy and guard
  subjects/    subject CRUD
  tasks/       task CRUD
  reviews/     grade a review, SM-2 applied, history
  plan/        computed plan, today, generate-and-save
  scheduler/   sm2.ts, scoring.ts, planner.ts, dates.ts (pure, tested)
  prisma/      PrismaService and module
prisma/        schema, migrations, seed
```

## Roadmap

- [x] Prisma schema, first migration, seed data
- [x] Docker Compose (database + API) and a multi-stage Dockerfile
- [x] SM-2 engine, weighted scoring, slot assignment with deferral
- [x] Auth, subjects, tasks, reviews and plan endpoints with OpenAPI docs
- [x] Unit tests and CI, including a `docker compose up` verification job
- [x] Single-page demo UI on top of the plan endpoints
- [x] Deployed demo with the seeded account
- [x] Sessions, session grading, deferral actions, quick add and weekly insights
- [ ] Day and week views from the design mock, wired to the API
