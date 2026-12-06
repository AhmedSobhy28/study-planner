import { parseDeadline, parseMinutes, parseQuickAdd } from './quick-add';

const today = '2026-12-06'; // a Sunday

describe('quick add parsing', () => {
  it('reads minutes and a relative day', () => {
    expect(parseQuickAdd('read chapter 3 tomorrow 45m', today)).toEqual({
      title: 'Read chapter 3',
      deadline: '2026-12-07',
      estimatedMinutes: 45,
    });
  });

  it('reads hours as minutes', () => {
    expect(parseMinutes('practice subnetting 1.5h')).toBe(90);
    expect(parseMinutes('lab 2 hours')).toBe(120);
  });

  it('reads "in 3 days"', () => {
    expect(parseDeadline('revise for exam in 3 days', today)).toBe('2026-12-09');
  });

  it('reads a weekday as the next one of that name', () => {
    expect(parseDeadline('essay friday', today)).toBe('2026-12-11');
    expect(parseDeadline('essay sunday', today)).toBe('2026-12-06');
  });

  it('leaves a title with no date or duration alone', () => {
    expect(parseQuickAdd('Binary search on answer space', today)).toEqual({
      title: 'Binary search on answer space',
      deadline: null,
      estimatedMinutes: null,
    });
  });

  it('treats "today" as a deadline and keeps the rest of the words', () => {
    expect(parseQuickAdd('deadlock notes today 30 min', today)).toEqual({
      title: 'Deadlock notes',
      deadline: today,
      estimatedMinutes: 30,
    });
  });

  it('collapses the spacing the removed tokens leave behind', () => {
    expect(parseQuickAdd('  finish   the   lab   tomorrow  ', today).title).toBe('Finish the lab');
  });
});
