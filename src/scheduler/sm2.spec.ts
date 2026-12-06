import { applyReview, DEFAULT_EASE_FACTOR, dueDate, MIN_EASE_FACTOR, nextEaseFactor } from './sm2';

const fresh = { easeFactor: DEFAULT_EASE_FACTOR, intervalDays: 0, repetitions: 0 };

describe('SM-2 ease factor', () => {
  it('keeps 2.5 for a grade of 4', () => {
    expect(nextEaseFactor(2.5, 4)).toBe(2.5);
  });

  it('raises the factor for a perfect grade', () => {
    expect(nextEaseFactor(2.5, 5)).toBe(2.6);
  });

  it('lowers the factor for a hard pass', () => {
    expect(nextEaseFactor(2.5, 3)).toBeCloseTo(2.36, 2);
  });

  it('never goes below 1.3, even after repeated lapses', () => {
    let factor = 2.5;
    for (let i = 0; i < 20; i += 1) {
      factor = nextEaseFactor(factor, 0);
    }
    expect(factor).toBe(MIN_EASE_FACTOR);
  });
});

describe('SM-2 intervals', () => {
  it('schedules the first pass one day out', () => {
    const result = applyReview(fresh, 4);
    expect(result).toMatchObject({ intervalDays: 1, repetitions: 1, lapsed: false });
  });

  it('schedules the second pass six days out', () => {
    const first = applyReview(fresh, 4);
    const second = applyReview(first, 4);
    expect(second.intervalDays).toBe(6);
    expect(second.repetitions).toBe(2);
  });

  it('multiplies the previous interval by the ease factor from the third pass on', () => {
    const first = applyReview(fresh, 5);
    const second = applyReview(first, 5);
    const third = applyReview(second, 5);
    // ease 2.8 after the third grade, so 6 * 2.8 = 16.8, rounded to 17
    expect(third.intervalDays).toBe(17);
    expect(third.repetitions).toBe(3);
  });

  it('resets a lapsed task to one day and zero repetitions', () => {
    const mature = { easeFactor: 2.6, intervalDays: 21, repetitions: 4 };
    const result = applyReview(mature, 2);
    expect(result.intervalDays).toBe(1);
    expect(result.repetitions).toBe(0);
    expect(result.lapsed).toBe(true);
  });

  it('still lowers the ease factor on a lapse', () => {
    const mature = { easeFactor: 2.5, intervalDays: 21, repetitions: 4 };
    expect(applyReview(mature, 1).easeFactor).toBeLessThan(2.5);
  });

  it('treats grade 3 as a pass and grade 2 as a lapse', () => {
    expect(applyReview(fresh, 3).lapsed).toBe(false);
    expect(applyReview(fresh, 2).lapsed).toBe(true);
  });

  it('never returns an interval below one day', () => {
    const tiny = { easeFactor: 1.3, intervalDays: 1, repetitions: 5 };
    expect(applyReview(tiny, 3).intervalDays).toBeGreaterThanOrEqual(1);
  });
});

describe('dueDate', () => {
  it('adds the interval in whole days', () => {
    expect(dueDate(new Date('2026-12-07T10:00:00.000Z'), 6).toISOString()).toBe('2026-12-13T10:00:00.000Z');
  });

  it('crosses a month boundary', () => {
    expect(dueDate(new Date('2026-12-30T00:00:00.000Z'), 6).toISOString()).toBe('2027-01-05T00:00:00.000Z');
  });
});
