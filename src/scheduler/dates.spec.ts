import { addDays, dateRange, daysBetween, fromDateKey, isDateKey, toDateKey } from './dates';

describe('date helpers', () => {
  it('formats a Date as its UTC calendar day', () => {
    expect(toDateKey(new Date('2026-12-07T23:30:00.000Z'))).toBe('2026-12-07');
  });

  it('parses a key back to UTC midnight', () => {
    expect(fromDateKey('2026-12-07').toISOString()).toBe('2026-12-07T00:00:00.000Z');
  });

  it('rejects keys that are not real calendar days', () => {
    expect(() => fromDateKey('2026-02-30')).toThrow('Invalid date key');
    expect(() => fromDateKey('07-12-2026')).toThrow('Invalid date key');
    expect(isDateKey('2026-02-30')).toBe(false);
    expect(isDateKey('2026-02-28')).toBe(true);
  });

  it('shifts across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-07', 0)).toBe('2026-12-07');
  });

  it('counts whole days, negative for the past', () => {
    expect(daysBetween('2026-12-07', '2026-12-07')).toBe(0);
    expect(daysBetween('2026-12-07', '2026-12-10')).toBe(3);
    expect(daysBetween('2026-12-07', '2026-12-01')).toBe(-6);
  });

  it('builds a contiguous range', () => {
    expect(dateRange('2026-12-30', 3)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });
});
