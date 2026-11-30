// India Standard Time (UTC+05:30) consistent calendar boundary resolution
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last7days'
  | 'last30days'
  | 'thisMonth'
  | 'previousMonth'
  | 'thisYear'
  | 'custom';

export interface ResolvedDateRange {
  start: Date;
  end: Date;
  previousStart: Date;
  previousEnd: Date;
  label: string;
}

function toIstDateParts(date: Date): { year: number; month: number; day: number } {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth(),
    day: ist.getUTCDate(),
  };
}

export function istDayStart(year: number, month: number, day: number): Date {
  const utcMs = Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS;
  return new Date(utcMs);
}

export function istDayEnd(year: number, month: number, day: number): Date {
  const utcMs = Date.UTC(year, month, day, 23, 59, 59, 999) - IST_OFFSET_MS;
  return new Date(utcMs);
}

export function parseIstDateString(dateStr: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new Error(`Invalid date string (expected YYYY-MM-DD): ${dateStr}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]) - 1,
    day: Number(match[3]),
  };
}

export function formatIstDate(date: Date): string {
  const { year, month, day } = toIstDateParts(date);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatIstTime(date: Date): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  const ss = String(ist.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function resolveDateRange(
  preset: DatePreset = 'today',
  startDateStr?: string,
  endDateStr?: string,
  referenceDate: Date = new Date(),
): ResolvedDateRange {
  const todayParts = toIstDateParts(referenceDate);

  let start: Date;
  let end: Date;
  let label = 'Today';

  if (preset === 'custom' && startDateStr && endDateStr) {
    const s = parseIstDateString(startDateStr);
    const e = parseIstDateString(endDateStr);
    start = istDayStart(s.year, s.month, s.day);
    end = istDayEnd(e.year, e.month, e.day);
    label = `${startDateStr} to ${endDateStr}`;
  } else if (preset === 'yesterday') {
    const d = new Date(Date.UTC(todayParts.year, todayParts.month, todayParts.day - 1));
    start = istDayStart(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    end = istDayEnd(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    label = 'Yesterday';
  } else if (preset === 'last7days') {
    const s = new Date(Date.UTC(todayParts.year, todayParts.month, todayParts.day - 6));
    start = istDayStart(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
    end = istDayEnd(todayParts.year, todayParts.month, todayParts.day);
    label = 'Last 7 Days';
  } else if (preset === 'last30days') {
    const s = new Date(Date.UTC(todayParts.year, todayParts.month, todayParts.day - 29));
    start = istDayStart(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
    end = istDayEnd(todayParts.year, todayParts.month, todayParts.day);
    label = 'Last 30 Days';
  } else if (preset === 'thisMonth') {
    start = istDayStart(todayParts.year, todayParts.month, 1);
    const lastDay = new Date(Date.UTC(todayParts.year, todayParts.month + 1, 0)).getUTCDate();
    end = istDayEnd(todayParts.year, todayParts.month, lastDay);
    label = 'This Month';
  } else if (preset === 'previousMonth') {
    const prev = new Date(Date.UTC(todayParts.year, todayParts.month - 1, 1));
    const y = prev.getUTCFullYear();
    const m = prev.getUTCMonth();
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    start = istDayStart(y, m, 1);
    end = istDayEnd(y, m, lastDay);
    label = 'Previous Month';
  } else if (preset === 'thisYear') {
    start = istDayStart(todayParts.year, 0, 1);
    end = istDayEnd(todayParts.year, 11, 31);
    label = 'This Year';
  } else {
    start = istDayStart(todayParts.year, todayParts.month, todayParts.day);
    end = istDayEnd(todayParts.year, todayParts.month, todayParts.day);
    label = 'Today';
  }

  const durationMs = end.getTime() - start.getTime() + 1;
  const previousEnd = new Date(start.getTime() - 1);
  const previousStart = new Date(previousEnd.getTime() - durationMs + 1);

  return { start, end, previousStart, previousEnd, label };
}
