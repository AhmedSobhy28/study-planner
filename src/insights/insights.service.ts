import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DateKey, dateRange, toDateKey } from '../scheduler/dates';

export interface SubjectMinutes {
  subjectId: string;
  subject: string;
  color: string | null;
  plannedMinutes: number;
  actualMinutes: number;
}

export interface DayInsight {
  date: DateKey;
  plannedMinutes: number;
  actualMinutes: number;
  sittings: number;
  outcomes: Record<string, number>;
}

export interface WeeklyInsights {
  from: DateKey;
  to: DateKey;
  plannedMinutes: number;
  actualMinutes: number;
  /** Actual over planned, rounded to two places. Null when nothing was planned. */
  adherence: number | null;
  bySubject: SubjectMinutes[];
  perDay: DayInsight[];
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

@Injectable()
export class InsightsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * A week in numbers: planned minutes per subject from the stored slots,
   * actual minutes from finished sessions, adherence per day and overall.
   * Nothing is charted here; this returns the numbers a chart would need.
   */
  async weekly(userId: string, from: DateKey, days: number): Promise<WeeklyInsights> {
    const keys = dateRange(from, days);
    const last = keys[keys.length - 1];
    const rangeStart = new Date(`${from}T00:00:00.000Z`);
    const rangeEnd = new Date(`${last}T23:59:59.999Z`);

    const [slots, sessions, tasks] = await Promise.all([
      this.prisma.studySlot.findMany({
        where: { userId, date: { gte: rangeStart, lte: rangeEnd } },
        select: { taskId: true, date: true, durationMinutes: true },
      }),
      this.prisma.studySession.findMany({
        where: { userId, startedAt: { gte: rangeStart, lte: rangeEnd } },
        select: { taskId: true, startedAt: true, actualMinutes: true, outcome: true },
      }),
      this.prisma.task.findMany({
        where: { userId },
        select: { id: true, subjectId: true, subject: { select: { name: true, color: true } } },
      }),
    ]);

    const taskById = new Map(tasks.map((task) => [task.id, task]));
    const subjects = new Map<string, SubjectMinutes>();
    const perDay = new Map<DateKey, DayInsight>(
      keys.map((key) => [
        key,
        { date: key, plannedMinutes: 0, actualMinutes: 0, sittings: 0, outcomes: { DONE: 0, PARTIAL: 0, SKIPPED: 0 } },
      ]),
    );

    const subjectRow = (taskId: string): SubjectMinutes => {
      const task = taskById.get(taskId);
      const id = task?.subjectId ?? 'unknown';
      const existing = subjects.get(id);
      if (existing) {
        return existing;
      }
      const row: SubjectMinutes = {
        subjectId: id,
        subject: task?.subject.name ?? 'Unknown',
        color: task?.subject.color ?? null,
        plannedMinutes: 0,
        actualMinutes: 0,
      };
      subjects.set(id, row);
      return row;
    };

    for (const slot of slots) {
      const key = toDateKey(slot.date);
      const day = perDay.get(key);
      if (day) {
        day.plannedMinutes += slot.durationMinutes;
      }
      subjectRow(slot.taskId).plannedMinutes += slot.durationMinutes;
    }

    for (const session of sessions) {
      const key = toDateKey(session.startedAt);
      const day = perDay.get(key);
      const minutes = session.actualMinutes ?? 0;
      if (day) {
        day.actualMinutes += minutes;
        day.sittings += 1;
        if (session.outcome) {
          day.outcomes[session.outcome] = (day.outcomes[session.outcome] ?? 0) + 1;
        }
      }
      subjectRow(session.taskId).actualMinutes += minutes;
    }

    const plannedMinutes = slots.reduce((sum, slot) => sum + slot.durationMinutes, 0);
    const actualMinutes = sessions.reduce((sum, session) => sum + (session.actualMinutes ?? 0), 0);

    return {
      from,
      to: last,
      plannedMinutes,
      actualMinutes,
      adherence: plannedMinutes ? round2(actualMinutes / plannedMinutes) : null,
      bySubject: [...subjects.values()].sort((a, b) => b.plannedMinutes - a.plannedMinutes),
      perDay: [...perDay.values()],
    };
  }
}
