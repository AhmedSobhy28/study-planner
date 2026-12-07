/**
 * Turn a pasted syllabus into task rows.
 *
 * Real syllabi arrive as one line per piece of work, sometimes with a subject
 * heading, sometimes with minutes, sometimes with a date. The parser takes the
 * line as it is and reports what it had to assume instead of inventing detail:
 * every row says whether the minutes were found or defaulted, and lines it
 * could not use come back in `skipped` so nothing disappears silently.
 */

export interface SyllabusRow {
  /** Subject named on the line, when the line names one. */
  subject: string | null;
  title: string;
  estimatedMinutes: number;
  /** YYYY-MM-DD, or null when the line carried no date. */
  deadline: string | null;
  /** True when the line had no minutes and the default was used. */
  assumedMinutes: boolean;
}

export interface SyllabusParse {
  rows: SyllabusRow[];
  /** Lines that were ignored, with the line itself, so nothing vanishes. */
  skipped: string[];
}

export const DEFAULT_SYLLABUS_MINUTES = 30;
const MIN_MINUTES = 5;
const MAX_MINUTES = 600;

const MINUTES_RE = /\b(\d{1,4})\s*(?:min|mins|minutes|m)\b/i;
const HOURS_RE = /\b(\d{1,2}(?:[.,]\d)?)\s*(?:h|hr|hrs|hour|hours)\b/i;
const ISO_DUE_RE = /\b(?:due|by|before)\s+(\d{4})-(\d{2})-(\d{2})\b/i;
const SHORT_DUE_RE = /\b(?:due|by|before)\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i;

function clampMinutes(value: number): number {
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(value)));
}

/** A line that is only a heading, e.g. "Week 3: Networking" or "Computer Networks:". */
const HEADING_RE = /^(?:week|unit|module|chapter|topic|part|section)\s*\d+\b/i;

function isHeading(line: string): boolean {
  if (MINUTES_RE.test(line) || HOURS_RE.test(line) || ISO_DUE_RE.test(line) || SHORT_DUE_RE.test(line)) {
    return false;
  }
  if (line.endsWith(':') && line.length <= 60) return true;
  // "Week 3: Networking" is a section marker, not something to study.
  return HEADING_RE.test(line) && line.split(/\s+/).length <= 6;
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function readDeadline(line: string, today: string): { deadline: string | null; rest: string } {
  const iso = ISO_DUE_RE.exec(line);
  if (iso) {
    const [, year, month, day] = iso;
    return {
      deadline: `${year}-${month}-${day}`,
      rest: line.replace(iso[0], ' '),
    };
  }
  const short = SHORT_DUE_RE.exec(line);
  if (short) {
    const [, day, month, year] = short;
    const baseYear = Number(today.slice(0, 4));
    const fullYear = year ? (year.length === 2 ? 2000 + Number(year) : Number(year)) : baseYear;
    const dayNumber = Number(day);
    const monthNumber = Number(month);
    if (dayNumber >= 1 && dayNumber <= 31 && monthNumber >= 1 && monthNumber <= 12) {
      return {
        deadline: `${fullYear}-${pad(monthNumber)}-${pad(dayNumber)}`,
        rest: line.replace(short[0], ' '),
      };
    }
  }
  return { deadline: null, rest: line };
}

function readMinutes(line: string): { minutes: number | null; rest: string } {
  const hours = HOURS_RE.exec(line);
  if (hours) {
    const value = Number(hours[1].replace(',', '.'));
    if (Number.isFinite(value) && value > 0) {
      return { minutes: clampMinutes(value * 60), rest: line.replace(hours[0], ' ') };
    }
  }
  const minutes = MINUTES_RE.exec(line);
  if (minutes) {
    const value = Number(minutes[1]);
    if (Number.isFinite(value) && value > 0) {
      return { minutes: clampMinutes(value), rest: line.replace(minutes[0], ' ') };
    }
  }
  return { minutes: null, rest: line };
}

function readSubject(
  line: string,
  knownSubjects: string[],
): { subject: string | null; rest: string } {
  const bracketed = /^\[([^\]]{1,60})\]\s*(.*)$/.exec(line);
  if (bracketed) {
    return { subject: bracketed[1].trim(), rest: bracketed[2] };
  }
  const known = knownSubjects
    .map((name) => name.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const name of known) {
    const prefix = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?::|-|–|—)\\s*`, 'i');
    if (prefix.test(line)) {
      return { subject: name, rest: line.replace(prefix, '') };
    }
  }
  const generic = /^([A-Za-z][A-Za-z &/'-]{1,40}):\s+(.+)$/.exec(line);
  if (generic) {
    const candidate = generic[1].trim();
    // "Read chapter 3: ..." is not a subject, so only short names with no verb-like words count.
    if (candidate.split(/\s+/).length <= 4) {
      return { subject: candidate, rest: generic[2] };
    }
  }
  return { subject: null, rest: line };
}

function cleanTitle(value: string): string {
  return value
    .replace(/[•*\-–—]+\s*$/, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s:,-]+/, '')
    .replace(/[\s:,-]+$/, '')
    .trim();
}

/**
 * @param text the pasted syllabus
 * @param knownSubjects subject names the user already has, so "Networks: ..." can be recognised
 * @param today YYYY-MM-DD, used for a year-less date like "due 20/12"
 */
export function parseSyllabus(text: string, knownSubjects: string[], today: string): SyllabusParse {
  const rows: SyllabusRow[] = [];
  const skipped: string[] = [];
  const seen = new Set<string>();

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[•*]\s*/, '');
    if (!line) continue;
    if (isHeading(line)) {
      skipped.push(raw.trim());
      continue;
    }

    const subject = readSubject(line, knownSubjects);
    const deadline = readDeadline(subject.rest, today);
    const minutes = readMinutes(deadline.rest);
    const title = cleanTitle(minutes.rest);

    if (!title || title.length < 2) {
      skipped.push(raw.trim());
      continue;
    }

    const key = `${(subject.subject ?? '').toLowerCase()}::${title.toLowerCase()}`;
    if (seen.has(key)) {
      skipped.push(raw.trim());
      continue;
    }
    seen.add(key);

    rows.push({
      subject: subject.subject,
      title: title.slice(0, 200),
      estimatedMinutes: minutes.minutes ?? DEFAULT_SYLLABUS_MINUTES,
      deadline: deadline.deadline,
      assumedMinutes: minutes.minutes === null,
    });
  }

  return { rows, skipped };
}
