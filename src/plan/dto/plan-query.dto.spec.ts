import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PlanQueryDto } from './plan-query.dto';

function parse(raw: Record<string, unknown>): PlanQueryDto {
  return plainToInstance(PlanQueryDto, raw);
}

function problems(raw: Record<string, unknown>): string[] {
  return validateSync(parse(raw)).flatMap((error) => Object.keys(error.constraints ?? {}));
}

describe('PlanQueryDto', () => {
  it('turns the query string days=7 into the number 7', () => {
    const dto = parse({ days: '7' });
    expect(dto.days).toBe(7);
    expect(problems({ days: '7' })).toEqual([]);
  });

  it('accepts a date range start as an ISO date string', () => {
    const dto = parse({ from: '2026-12-07', days: '3' });
    expect(dto.from).toBe('2026-12-07');
    expect(dto.days).toBe(3);
    expect(problems({ from: '2026-12-07', days: '3' })).toEqual([]);
  });

  it('accepts an empty query so the controller can default to seven days', () => {
    expect(problems({})).toEqual([]);
    expect(parse({}).days).toBeUndefined();
  });

  it('rejects a day count that is not a number', () => {
    expect(problems({ days: 'seven' })).toContain('isInt');
  });

  it('rejects a day count outside 1 to 31', () => {
    expect(problems({ days: '0' })).toContain('min');
    expect(problems({ days: '32' })).toContain('max');
  });

  it('rejects a start date that is not an ISO date', () => {
    expect(problems({ from: '7 December' })).toContain('isDateString');
  });
});
