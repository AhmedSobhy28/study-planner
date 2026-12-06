/**
 * Natural-language quick add.
 *
 * "read chapter 3 tomorrow 45m" becomes a title, a deadline and an estimate.
 * Pure and clock-free: the caller passes today's date key, so the same text
 * always parses the same way for a given day and the rules can be tested
 * directly. Anything the parser does not recognise stays in the title.
 */
import { addDays, DateKey } from '../scheduler/dates';

export interface ParsedQuickAdd {
  title: string;
  deadline: DateKey | null;
  estimatedMinutes: number | null;
}

const MINUTES = /(\d{1,3})\s*(?:m|min|mins|minute|minutes)\b/i;
const HOURS = /(\d{1,2}(?:\.\d)?)\s*(?:h|hr|hrs|hour|hours)\b/i;
const IN_DAYS = /\bin\s+(\d{1,2})\s+days?\b/i;
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Minutes from an explicit "45m" / "1.5h", or null. Hours win when both appear. */
export function parseMinutes(text: string): number | null {
  const hours = HOURS.exec(text);
  if (hours) {
    return Math.round(Number(hours[1]) * 60);
  }
  const minutes = MINUTES.exec(text);
  if (minutes) {
    return Number(minutes[1]);
  }
  return null;
}

/** A date key from "today", "tomorrow", "in 3 days" or a weekday name, or null. */
export function parseDeadline(text: string, today: DateKey): DateKey | null {
  const lower = text.toLowerCase();
  if (/\btoday\b/.test(lower)) {
    return today;
  }
  if (/\btomorrow\b/.test(lower)) {
    return addDays(today, 1);
  }
  const inDays = IN_DAYS.exec(lower);
  if (inDays) {
    return addDays(today, Number(inDays[1]));
  }
  const todayIndex = new Date(`${today}T00:00:00.000Z`).getUTCDay();
  for (let index = 0; index < WEEKDAYS.length; index += 1) {
    if (new RegExp(`\\b${WEEKDAYS[index]}\\b`, 'i').test(lower)) {
      const delta = (index - todayIndex + 7) % 7;
      return addDays(today, delta);
    }
  }
  return null;
}

/** Strip the tokens that were read as time or date, and tidy the leftovers. */
export function cleanTitle(text: string): string {
  let title = text
    .replace(MINUTES, ' ')
    .replace(HOURS, ' ')
    .replace(IN_DAYS, ' ')
    .replace(/\b(today|tomorrow)\b/gi, ' ')
    .replace(new RegExp(`\\b(${WEEKDAYS.join('|')})\\b`, 'gi'), ' ');
  title = title
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/^[\s,.;:\-–—]+|[\s,.;:\-–—]+$/g, '');
  if (title) {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }
  return title;
}

export function parseQuickAdd(text: string, today: DateKey): ParsedQuickAdd {
  const trimmed = text.trim();
  return {
    title: cleanTitle(trimmed),
    deadline: parseDeadline(trimmed, today),
    estimatedMinutes: parseMinutes(trimmed),
  };
}
