/**
 * Demo data: one account, three subjects and about twenty tasks.
 * Run with `npm run db:seed` after the migrations.
 */
import { PrismaClient } from '@prisma/client';
import { hashSync } from 'bcryptjs';

const prisma = new PrismaClient();

const DEMO_EMAIL = process.env.DEMO_EMAIL ?? 'demo@studyp.local';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'demo1234';

function daysFromNow(days: number): Date {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

async function main(): Promise<void> {
  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: {},
    create: {
      email: DEMO_EMAIL,
      name: 'Demo Student',
      passwordHash: hashSync(DEMO_PASSWORD, 10),
    },
  });

  await prisma.studySession.deleteMany({ where: { userId: user.id } });
  await prisma.studySlot.deleteMany({ where: { userId: user.id } });
  await prisma.review.deleteMany({ where: { userId: user.id } });
  await prisma.task.deleteMany({ where: { userId: user.id } });
  await prisma.subject.deleteMany({ where: { userId: user.id } });

  const subjectSeed = [
    { name: 'Computer Networks', color: '#22d3ee' },
    { name: 'Data Structures', color: '#f59e0b' },
    { name: 'Operating Systems', color: '#a78bfa' },
  ];
  const subjects = [];
  for (const subject of subjectSeed) {
    subjects.push(await prisma.subject.create({ data: { ...subject, userId: user.id } }));
  }

  const tasks = [
    { title: 'Subnetting practice: /26 and /27', subject: 0, difficulty: 'HARD', minutes: 60, inDays: 1, priority: 5 },
    { title: 'OSPF vs EIGRP summary notes', subject: 0, difficulty: 'MEDIUM', minutes: 45, inDays: 3, priority: 4 },
    { title: 'VLAN lab in Packet Tracer', subject: 0, difficulty: 'MEDIUM', minutes: 60, inDays: 5, priority: 4 },
    { title: 'ACL rules walkthrough', subject: 0, difficulty: 'HARD', minutes: 45, inDays: 8, priority: 3 },
    { title: 'NAT and PAT exercises', subject: 0, difficulty: 'MEDIUM', minutes: 40, inDays: 11, priority: 3 },
    { title: 'STP and port states', subject: 0, difficulty: 'EASY', minutes: 30, inDays: 14, priority: 2 },
    { title: 'IPv6 addressing basics', subject: 0, difficulty: 'MEDIUM', minutes: 40, inDays: 17, priority: 2 },

    { title: 'Binary search on answer space', subject: 1, difficulty: 'HARD', minutes: 25, inDays: 2, priority: 5 },
    { title: 'Graph traversal: BFS and DFS', subject: 1, difficulty: 'MEDIUM', minutes: 45, inDays: 4, priority: 4 },
    { title: 'Dynamic programming: knapsack', subject: 1, difficulty: 'HARD', minutes: 60, inDays: 7, priority: 4 },
    { title: 'Heaps and priority queues', subject: 1, difficulty: 'MEDIUM', minutes: 40, inDays: 10, priority: 3 },
    { title: 'Hash tables and collisions', subject: 1, difficulty: 'EASY', minutes: 30, inDays: 13, priority: 2 },
    { title: 'Sorting complexity table', subject: 1, difficulty: 'EASY', minutes: 25, inDays: 19, priority: 2 },

    { title: 'Process scheduling: round robin', subject: 2, difficulty: 'MEDIUM', minutes: 45, inDays: 1, priority: 5 },
    { title: 'Deadlock detection notes', subject: 2, difficulty: 'MEDIUM', minutes: 40, inDays: 3, priority: 4 },
    { title: 'Virtual memory and paging', subject: 2, difficulty: 'HARD', minutes: 50, inDays: 6, priority: 4 },
    { title: 'File systems comparison', subject: 2, difficulty: 'EASY', minutes: 30, inDays: 9, priority: 2 },
    { title: 'Threads vs processes', subject: 2, difficulty: 'EASY', minutes: 25, inDays: 12, priority: 2 },
    { title: 'Semaphores and mutexes', subject: 2, difficulty: 'MEDIUM', minutes: 40, inDays: 15, priority: 3 },
    { title: 'Exam revision: all chapters', subject: 2, difficulty: 'HARD', minutes: 60, inDays: 20, priority: 5 },
    { title: 'Practice exam: full paper', subject: 2, difficulty: 'HARD', minutes: 90, inDays: 18, priority: 2 },
  ] as const;

  const created: { id: string; title: string }[] = [];
  for (const task of tasks) {
    const row = await prisma.task.create({
      data: {
        userId: user.id,
        subjectId: subjects[task.subject].id,
        title: task.title,
        difficulty: task.difficulty,
        estimatedMinutes: task.minutes,
        deadline: daysFromNow(task.inDays),
        priority: task.priority,
        dueAt: daysFromNow(0),
      },
    });
    created.push({ id: row.id, title: row.title });
  }

  // Two sittings the demo account has already done, one of them graded, so the
  // reviews page has real history and the day shows progress rather than a wall
  // of untouched work. Grading goes through the same SM-2 arithmetic the API
  // uses, so the next due dates are the ones the planner would produce.
  const sittings = [
    { title: 'Subnetting practice: /26 and /27', minutes: 40, grade: 4, daysAgo: 1 },
    { title: 'Process scheduling: round robin', minutes: 30, grade: 3, daysAgo: 1 },
  ];
  for (const sitting of sittings) {
    const task = created.find((row) => row.title === sitting.title);
    if (!task) continue;
    const reviewedAt = daysFromNow(-sitting.daysAgo);
    const intervalAfter = sitting.grade >= 4 ? 1 : 1;
    const review = await prisma.review.create({
      data: {
        taskId: task.id,
        userId: user.id,
        grade: sitting.grade,
        easeFactorBefore: 2.5,
        easeFactorAfter: sitting.grade >= 4 ? 2.5 : 2.36,
        intervalBefore: 0,
        intervalAfter,
        repetitionsAfter: 1,
        reviewedAt,
      },
    });
    await prisma.task.update({
      where: { id: task.id },
      data: {
        easeFactor: sitting.grade >= 4 ? 2.5 : 2.36,
        intervalDays: intervalAfter,
        repetitions: 1,
        lastReviewedAt: reviewedAt,
        dueAt: daysFromNow(sitting.grade >= 4 ? 1 : 1),
      },
    });
    const startedAt = new Date(reviewedAt);
    startedAt.setUTCHours(9, 0, 0, 0);
    const endedAt = new Date(startedAt.getTime() + sitting.minutes * 60 * 1000);
    await prisma.studySession.create({
      data: {
        userId: user.id,
        taskId: task.id,
        startedAt,
        endedAt,
        plannedMinutes: sitting.minutes,
        actualMinutes: sitting.minutes,
        outcome: 'PARTIAL',
        grade: sitting.grade,
        reviewId: review.id,
      },
    });
  }

  console.log(`Seeded ${tasks.length} tasks and ${sittings.length} graded sittings for ${DEMO_EMAIL} (password: ${DEMO_PASSWORD}).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
