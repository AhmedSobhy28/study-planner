import { findPlacements, freeWindows, DEFAULT_PLACEMENT_OPTIONS } from './placement';

const options = DEFAULT_PLACEMENT_OPTIONS;

describe('placement', () => {
  it('places an empty day from the day start, in sessions of at most 50 minutes', () => {
    expect(findPlacements([], 120, options)).toEqual([
      { startMinute: 540, durationMinutes: 50 },
      { startMinute: 600, durationMinutes: 50 },
      { startMinute: 660, durationMinutes: 20 },
    ]);
  });

  it('leaves a gap after a booked block', () => {
    const placements = findPlacements([{ startMinute: 540, durationMinutes: 50 }], 30, options);
    expect(placements).toEqual([{ startMinute: 600, durationMinutes: 30 }]);
  });

  it('returns null when the day cannot hold the minutes', () => {
    expect(findPlacements([], 400, options)).toBeNull();
  });

  it('does not place a sitting shorter than the minimum', () => {
    const placements = findPlacements([{ startMinute: 540, durationMinutes: 140 }], 10, options);
    expect(placements).toBeNull();
  });

  it('fills a window that sits between two booked blocks', () => {
    const windows = freeWindows(
      [
        { startMinute: 540, durationMinutes: 50 },
        { startMinute: 640, durationMinutes: 50 },
      ],
      options,
    );
    expect(windows[0]).toEqual({ startMinute: 600, durationMinutes: 40 });
  });

  it('returns no sittings for zero minutes', () => {
    expect(findPlacements([], 0, options)).toEqual([]);
  });
});
