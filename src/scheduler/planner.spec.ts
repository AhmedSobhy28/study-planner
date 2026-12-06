import { DEFAULT_PLAN_OPTIONS, PlannableTask, PlanOptions, buildPlan, slotsForDate } from './planner';

const START = '2026-12-07';

function task(overrides: Partial<PlannableTask> = {}): PlannableTask {
  return {
    id: 'task-1',
    title: 'Task',
    priority: 3,
    difficulty: 'MEDIUM',
    deadline: null,
    dueAt: null,
    estimatedMinutes: 60,
    ...overrides,
  };
}

function options(overrides: Partial<PlanOptions> = {}): PlanOptions {
  return { ...DEFAULT_PLAN_OPTIONS, startDate: START, days: 3, ...overrides };
}

describe('buildPlan', () => {
  it('places a single task on the first day at the start of the study window', () => {
    const plan = buildPlan([task({ estimatedMinutes: 40 })], [], options());
    expect(plan.slots).toHaveLength(1);
    expect(plan.slots[0]).toMatchObject({ date: START, startMinute: 540, durationMinutes: 40 });
    expect(plan.deferred).toHaveLength(0);
  });

  it('splits long work into sessions of at most maxSessionMinutes', () => {
    const plan = buildPlan([task({ estimatedMinutes: 120 })], [], options());
    expect(plan.slots.map((s) => s.durationMinutes)).toEqual([50, 50, 20]);
    expect(plan.slots[1].startMinute).toBeGreaterThanOrEqual(540 + 50);
  });

  it('never books more than the daily capacity and spills to the next day', () => {
    const tasks = [
      task({ id: 'a', title: 'A', estimatedMinutes: 120, priority: 5, deadline: START }),
      task({ id: 'b', title: 'B', estimatedMinutes: 120, priority: 4, deadline: '2026-12-08' }),
      task({ id: 'c', title: 'C', estimatedMinutes: 120, priority: 3, deadline: '2026-12-09' }),
    ];
    const plan = buildPlan(tasks, [], options({ dailyMinutes: 150 }));
    for (const day of plan.days) {
      const minutes = slotsForDate(plan, day).reduce((t, s) => t + s.durationMinutes, 0);
      expect(minutes).toBeLessThanOrEqual(150);
    }
    expect(plan.slots.some((s) => s.date === '2026-12-08')).toBe(true);
    expect(plan.scheduledMinutes).toBe(360);
  });

  it('works around blocks that are already on the calendar', () => {
    const plan = buildPlan(
      [task({ estimatedMinutes: 60 })],
      [{ date: START, startMinute: 540, durationMinutes: 60 }],
      options(),
    );
    expect(plan.slots[0].date).toBe(START);
    expect(plan.slots[0].startMinute).toBeGreaterThanOrEqual(540 + 60);
  });

  it('gives the more urgent task the earlier slot', () => {
    const plan = buildPlan(
      [
        task({ id: 'calm', title: 'Calm', priority: 2, estimatedMinutes: 60 }),
        task({ id: 'urgent', title: 'Urgent', priority: 5, deadline: START, estimatedMinutes: 60 }),
      ],
      [],
      options({ dailyMinutes: 60 }),
    );
    expect(plan.slots[0]).toMatchObject({ taskId: 'urgent', startMinute: 540 });
  });

  it('holds low-priority work back until the scoring work has its capacity', () => {
    const plan = buildPlan(
      [
        task({ id: 'low', title: 'Low', priority: 1, estimatedMinutes: 120 }),
        task({ id: 'high', title: 'High', priority: 5, deadline: START, estimatedMinutes: 120 }),
      ],
      [],
      options({ days: 1, dailyMinutes: 150 }),
    );
    const first = plan.slots[0];
    expect(first.taskId).toBe('high');
    const lowMinutes = plan.slots
      .filter((s) => s.taskId === 'low')
      .reduce((t, s) => t + s.durationMinutes, 0);
    expect(lowMinutes).toBeLessThanOrEqual(30);
    expect(plan.deferred.map((d) => d.taskId)).toContain('low');
  });

  it('reports work it could not place instead of overbooking', () => {
    const plan = buildPlan(
      [task({ estimatedMinutes: 400, priority: 5, deadline: START })],
      [],
      options({ days: 1, dailyMinutes: 150 }),
    );
    expect(plan.scheduledMinutes).toBeLessThanOrEqual(150);
    expect(plan.deferred).toHaveLength(1);
    expect(plan.deferred[0]).toMatchObject({ taskId: 'task-1', reason: 'NO_CAPACITY' });
    expect(plan.deferred[0].remainingMinutes).toBeGreaterThan(0);
  });

  it('subtracts minutes already planned for a task', () => {
    const plan = buildPlan([task({ estimatedMinutes: 60, plannedMinutes: 60 })], [], options());
    expect(plan.slots).toHaveLength(0);
    expect(plan.deferred).toHaveLength(0);
  });

  it('is deterministic: the same input gives the same plan', () => {
    const tasks = [
      task({ id: 'a', estimatedMinutes: 30 }),
      task({ id: 'b', estimatedMinutes: 30 }),
      task({ id: 'c', estimatedMinutes: 30 }),
    ];
    const first = buildPlan(tasks, [], options());
    const second = buildPlan([...tasks].reverse(), [], options());
    expect(second.slots.map((s) => s.taskId)).toEqual(first.slots.map((s) => s.taskId));
  });

  it('reports the capacity of the whole window', () => {
    const plan = buildPlan([], [], options({ days: 4, dailyMinutes: 120 }));
    expect(plan.capacityMinutes).toBe(480);
    expect(plan.endDate).toBe('2026-12-10');
  });

  it('rejects impossible limits instead of silently producing an odd plan', () => {
    expect(() => buildPlan([], [], options({ days: 0 }))).toThrow('days must be a positive integer');
    expect(() => buildPlan([], [], options({ dailyMinutes: 5, minSessionMinutes: 15 }))).toThrow(
      'dailyMinutes must be at least minSessionMinutes',
    );
  });
});
