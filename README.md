# Study Planner

A study scheduler that decides **what to study next**, not just what is due. You add subjects and tasks, say how
hard each one is and when it is due, and the planner fills your week with dated sittings: which task, which day,
what time, how long. Graded sittings feed a spaced-repetition curve, so a topic you struggled with comes back
tomorrow and one you know cold comes back in three weeks.

NestJS + PostgreSQL + Prisma for the API, vanilla JS for the front end (no framework, no build step), and a
scheduler that is plain TypeScript with no database in it, so every rule is unit tested on its own.

**Live demo: <https://study-planner-zeta-eight.vercel.app/>** — sign in with `demo@studyp.local` / `demo1234`, or
press *Open the demo account*. API docs: <https://study-planner-zeta-eight.vercel.app/docs>.

![Today's plan](docs/screenshots/day.png)

## What the app does

| View | What it shows |
| --- | --- |
| **Today** | The day's sittings in time order with a live score per task, one-tap start/end, grading after a sitting, quick add in one line (`read chapter 3 tomorrow 45m`), paste-a-syllabus, today's capacity, and the deferred panel with *Pull into today* / *Tomorrow* |
| **Week** | Seven days of committed minutes against each day's capacity, every sitting listed per day, deferred work marked on the day it was pushed from, and *Auto-plan the week* |
| **Subjects** | Per subject: planned minutes, minutes actually sat, tasks due now, and the next thing due |
| **Reviews** | The sittings already graded, then the tasks whose spaced-repetition date has arrived |

A new account starts empty on purpose: no default subjects, an empty state that says what to do first, and no
button that cannot do anything yet. The demo account is the only account the seed touches.

| Phone (390 px) | Phone, syllabus paste |
| --- | --- |
| ![Today on a phone](docs/screenshots/day-390.png) | ![Syllabus rows on a phone](docs/screenshots/syllabus-rows-390.png) |

## The scheduler

### 1. Score: how much a task deserves the next free slot

```
score = priorityWeight × deadlineWeight × difficultyWeight × dueBoost
```

| Weight | Rule |
| --- | --- |
| `priorityWeight` | The user's own 1-5 ranking, centred on 3: `1 + (priority - 3) × 0.15`, so a normal task scores 1.00 and each step is worth 15% |
| `deadlineWeight` | Overdue 3.0, due today 2.2, otherwise `max(1, 2 / (1 + daysLeft) + 1)`; no deadline sits at a flat 0.8 so undated work never outranks dated work |
| `difficultyWeight` | Easy 0.9, medium 1.0, hard 1.15 |
| `dueBoost` | 1.3 when the task's spaced-repetition date has arrived, because forgetting costs more than delaying new material |

**Worked example.** *Binary search on answer space*: priority 5, hard, due in 2 days, review due today.

```
1.30 (priority) × 1.6667 (deadline: 2/3 + 1) × 1.15 (hard) × 1.3 (review due) = 3.24
```

That is the `score 3.24` printed on the row in the screenshot above. The numbers come from
`src/scheduler/scoring.ts`; `scoreTask` and `breakdownScore` are pure functions of the task and a date key, so the
score for a day is reproducible and does not depend on the clock.

### 2. Placement: where a sitting can go

Within a day: nothing before 09:00, at most 150 minutes of study, sittings of at most 50 minutes, at least 15
minutes each, a 10-minute gap between sittings, and never overlapping a block already booked. Tasks longer than
50 minutes are split into consecutive sittings rather than dropped.

### 3. Deferral: what happens when the day is full

A task scoring **below 1.5** is held back until every task above the threshold has taken its capacity, and then it
may use at most half of the remaining minutes (`lowPriorityShare`). Anything that still does not fit is returned
in `deferred` with a reason (`NO_CAPACITY` or `LOW_PRIORITY_CAP`) instead of being crammed into a full day. The
deferred panel is where the user decides: pull it into today (the API answers honestly that today now runs past
its limit) or push it to tomorrow.

In the demo account *Sorting complexity table* scores `0.85 × 1.1667 × 0.9 × 1.0 = 0.89`, below the threshold, so
it lands in the deferred panel instead of the day.

### 4. Reviews: SM-2

A graded sitting updates the task with SuperMemo 2: a grade of 3 or more passes, the interval grows 1 day, then 6
days, then `previous interval × ease factor`; a grade below 3 is a lapse and brings the task back tomorrow with
the repetition count reset. Ease starts at 2.5 and never drops below 1.3, updated as
`EF' = EF + (0.1 - (5 - q) × (0.08 + (5 - q) × 0.02))`. The next review date then feeds `dueBoost` in the score,
so a lapsed task jumps the queue.

## Screenshots

| Week | Subjects | Reviews |
| --- | --- | --- |
| ![Week](docs/screenshots/week.png) | ![Subjects](docs/screenshots/subjects.png) | ![Reviews](docs/screenshots/reviews.png) |

## Run it locally

```bash
cp .env.example .env      # then change POSTGRES_PASSWORD and JWT_SECRET
docker compose up --build
```

The API waits for the database healthcheck, applies the Prisma migrations on an empty database, and serves on
<http://localhost:3000>. Open <http://localhost:3000/docs> for the OpenAPI documentation, which is generated from
the controller decorators rather than written by hand. The front end is served at `/` and the design reference it
was built from stays at `/mock/`.

Seed the demo account (one account, three subjects, twenty-one tasks, two graded sittings):

```bash
npm ci
npm run db:seed
```

| | |
| --- | --- |
| Demo account | `demo@studyp.local` / `demo1234` |
| Health | `GET /health` → `{"status":"ok","database":"up"}` |
| Docs | `GET /docs`, JSON at `GET /docs-json` |

Without Docker: point `DATABASE_URL` at any Postgres 14+, run `npx prisma migrate deploy`, then
`npm run start:dev`.

## Tests and CI

```bash
npm run lint      # eslint, --max-warnings 0
npm test          # jest, 108 cases in 15 suites
npm run build     # nest build
```

The scheduler, SM-2 engine, placement, dates, plan, sessions, insights and auth services are covered by unit
tests; the rest of the API is exercised through its services. CI (`.github/workflows/ci.yml`) runs lint, test and
build on every push, then a second job that does `docker compose up --build`, waits for `/health`, signs in, adds a
task, generates a plan, and tears the stack down.

## API

Everything under `/` except `/health`, `/auth/*`, `/docs` needs `Authorization: Bearer <token>`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/auth/register`, `/auth/login` | Account, JWT |
| `GET` | `/auth/me` | The signed-in user |
| `GET`/`POST` | `/subjects` | List, create |
| `PATCH`/`DELETE` | `/subjects/:id` | Rename, remove |
| `GET`/`POST` | `/tasks` | List, create |
| `PATCH`/`DELETE` | `/tasks/:id` | Edit, remove |
| `POST` | `/tasks/quick-add` | One line in, a task out |
| `POST` | `/tasks/parse-syllabus` | Pasted lines in, editable rows out (nothing is saved) |
| `POST` | `/tasks/:id/grade` | Grade a task, SM-2 moves its review date |
| `POST` | `/plan/generate` | Build the plan |
| `GET` | `/plan`, `/plan/today`, `/plan/stored` | Stored plan, today's sittings, the plan window |
| `POST` | `/plan/defer` | Move a deferred task to a day, or answer why it cannot go |
| `POST` | `/sessions` | Start a sitting |
| `PATCH` | `/sessions/:id/end` | End it: actual minutes, outcome, remaining estimate |
| `GET` | `/insights/weekly` | Minutes planned and sat per subject |
| `GET` | `/tasks/:taskId/reviews` | Review history for a task |

## Deploy

The live demo is the API as one serverless function on Vercel with a Neon Postgres database. Nothing in the
repository is Vercel-specific except three small pieces:

- `api/index.ts` boots Nest behind an Express adapter once per container, so the app is not rebuilt on every
  request. It calls the same `configureApp` as `src/main.ts`, so validation and `/docs` behave on Vercel exactly
  as they do in Docker.
- `vercel.json` rewrites every path to that function, which is how `/docs` and the static front end keep working.
- `npm run vercel-build` is the build command: `prisma generate && prisma migrate deploy && npm run db:seed`.

| Environment variable | Value |
| --- | --- |
| `DATABASE_URL` | Neon **pooled** connection string, ending in `sslmode=require` |
| `DIRECT_URL` | Neon **direct** connection string, used by `prisma migrate deploy` |
| `JWT_SECRET` | Any long random string |

## What is not here

- No email verification, password reset or refresh tokens: one JWT, seven days.
- No calendar sync. The plan lives in the database, and a sitting is only ever created by the app.
- The syllabus parser reads one line per piece of work, with `Subject: title 45 min due 2026-12-20` as the richest
  form. A line with no subject stays unassigned and must be given one before it can be added; nothing is invented.
- Times are stored in the user's local day boundaries only as date keys; there is no timezone per account yet.
