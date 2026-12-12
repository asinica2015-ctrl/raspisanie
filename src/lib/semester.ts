import type { Semester } from './types';

const DAY_MS = 86400000;
const parse = (d: string) => new Date(d + 'T00:00:00Z').getTime();

export function semesterWeeks(s?: Semester | null): number {
  if (!s) return 16;
  return Math.max(1, Math.ceil((parse(s.end_date) - parse(s.start_date) + DAY_MS) / (7 * DAY_MS)));
}

/** Номер недели семестра (с 1) и её тип: 1 — числитель, 2 — знаменатель. null, если дата вне семестра. */
export function weekInfo(s: Semester | null | undefined, date: Date): { n: number; type: 1 | 2 } | null {
  if (!s) return null;
  const t = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  if (t < parse(s.start_date) || t > parse(s.end_date)) return null;
  const n = Math.floor((t - parse(s.start_date)) / (7 * DAY_MS)) + 1;
  const first = s.first_week === 2 ? 2 : 1;
  const type = (n % 2 === 1 ? first : 3 - first) as 1 | 2;
  return { n, type };
}

export const fmtDate = (d: string | null | undefined) => (d ? d.split('-').reverse().join('.') : '');
export const fmtShort = (d: string | null | undefined) => (d ? d.split('-').reverse().slice(0, 2).join('.') : '');
export const fmtPeriod = (s?: Semester | null) => (s ? `с ${fmtDate(s.start_date)} по ${fmtDate(s.end_date)}` : '');
