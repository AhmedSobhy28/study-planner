import {
  DISTANT_DEADLINE_FLOOR,
  NO_DEADLINE_WEIGHT,
  ScorableTask,
  breakdownScore,
  compareTasks,
  deadlineWeight,
  priorityWeight,
  scoreTask,
} from './scoring';

const TODAY = '2026-12-07';

function task(overrides: Partial<ScorableTask> = {}): ScorableTask {
  return { id: 'task-1', priority: 3, difficulty: 'MEDIUM', deadline: null, dueAt: null, ...overrides };
}

describe('priorityWeight', () => {
  it('is 1.0 for a normal priority and 15% per step', () => {
    expect(priorityWeight(3)).toBe(1);
    expect(priorityWeight(5)).toBeCloseTo(1.3, 5);
    expect(priorityWeight(1)).toBeCloseTo(0.7, 5);
  });

  it('clamps out-of-range priorities instead of exploding the score', () => {
    expect(priorityWeight(9)).toBe(priorityWeight(5));
    expect(priorityWeight(0)).toBe(priorityWeight(1));
  });
});

describe('deadlineWeight', () => {
  it('ranks overdue above due today above due later', () => {
    const overdue = deadlineWeight('2026-12-05', TODAY);
    const dueToday = deadlineWeight('2026-12-07', TODAY);
    const tomorrow = deadlineWeight('2026-12-08', TODAY);
    const later = deadlineWeight('2026-12-20', TODAY);
    expect(overdue).toBeGreaterThan(dueToday);
    expect(dueToday).toBeGreaterThan(tomorrow);
    expect(tomorrow).toBeGreaterThan(later);
  });

  it('decays toward the floor for distant deadlines', () => {
    const far = deadlineWeight('2027-06-01', TODAY);
    expect(far).toBeGreaterThanOrEqual(DISTANT_DEADLINE_FLOOR);
    expect(far).toBeLessThan(1.02);
  });

  it('gives undated work a fixed low weight', () => {
    expect(deadlineWeight(null, TODAY)).toBe(NO_DEADLINE_WEIGHT);
    expect(NO_DEADLINE_WEIGHT).toBeLessThan(deadlineWeight('2026-12-20', TODAY));
  });
});

describe('scoreTask', () => {
  it('multiplies priority, deadline, difficulty and the due boost', () => {
    const b = breakdownScore(
      task({ priority: 5, difficulty: 'HARD', deadline: '2026-12-08', dueAt: '2026-12-06' }),
      TODAY,
    );
    expect(b.total).toBeCloseTo(b.priority * b.deadline * b.difficulty * b.dueBoost, 2);
    expect(b.dueBoost).toBeGreaterThan(1);
  });

  it('prefers a hard task over an easy one with everything else equal', () => {
    expect(scoreTask(task({ difficulty: 'HARD' }), TODAY)).toBeGreaterThan(
      scoreTask(task({ difficulty: 'EASY' }), TODAY),
    );
  });

  it('boosts a task whose review is due and not one due later', () => {
    expect(scoreTask(task({ dueAt: '2026-12-07' }), TODAY)).toBeGreaterThan(
      scoreTask(task({ dueAt: '2026-12-20' }), TODAY),
    );
  });

  it('gives the same answer every time for the same day', () => {
    const t = task({ priority: 4, deadline: '2026-12-09' });
    expect(scoreTask(t, TODAY)).toBe(scoreTask(t, TODAY));
  });
});

describe('compareTasks', () => {
  it('puts the highest score first', () => {
    const urgent = task({ id: 'urgent', deadline: '2026-12-07', priority: 5 });
    const calm = task({ id: 'calm' });
    expect([calm, urgent].sort((a, b) => compareTasks(a, b, TODAY)).map((t) => t.id)).toEqual([
      'urgent',
      'calm',
    ]);
  });

  it('breaks ties by deadline, then id', () => {
    const a = task({ id: 'b-task', deadline: '2026-12-09' });
    const b = task({ id: 'a-task', deadline: '2026-12-08' });
    expect(compareTasks(a, b, TODAY)).toBeGreaterThan(0);

    const c = task({ id: 'c-task' });
    const d = task({ id: 'd-task' });
    expect([d, c].sort((x, y) => compareTasks(x, y, TODAY)).map((t) => t.id)).toEqual([
      'c-task',
      'd-task',
    ]);
  });
});
