import type { Bell, Dataset } from './types';
import { PAIR_HALVES } from './constants';

export const MAX_PAIRS = 12;

const toHM = (s: string) => {
  const [h, m] = s.split('.');
  return `${h.padStart(2, '0')}:${m}`;
};

/** Стандартная сетка (используется, пока в базе нет своей). */
export const DEFAULT_BELLS: Omit<Bell, 'id'>[] = PAIR_HALVES.map(([a, b], slot) => {
  const [a1, a2] = a.split('-');
  const [b1, b2] = b.split('-');
  return { slot, h1_start: toHM(a1), h1_end: toHM(a2), h2_start: toHM(b1), h2_end: toHM(b2), shift: 1 };
});

/** «08:00» → «8.00» (как в расписаниях вузов) */
export const fmtTime = (t: string) => {
  const [h, m] = t.split(':');
  return `${parseInt(h, 10)}.${m}`;
};

/** Сколько пар в дне (по настроенной сетке звонков). */
export function bellCount(ds: Pick<Dataset, 'bells'>): number {
  return ds.bells?.length ? Math.max(...ds.bells.map((b) => b.slot)) + 1 : DEFAULT_BELLS.length;
}

/** Смена (1 или 2), к которой относится пара. */
export function bellShift(ds: Pick<Dataset, 'bells'>, slot: number): number {
  return bellOf(ds, slot)?.shift ?? 1;
}

export const hasTwoShifts = (ds: Pick<Dataset, 'bells'>) =>
  Array.from({ length: bellCount(ds) }, (_, i) => bellShift(ds, i)).some((x) => x === 2);

export function bellOf(ds: Pick<Dataset, 'bells'>, slot: number): Omit<Bell, 'id'> | undefined {
  return ds.bells?.find((b) => b.slot === slot) ?? DEFAULT_BELLS.find((b) => b.slot === slot);
}

/** Две половины пары: «14.00-14.45» и «14.50-15.35» */
export function bellHalves(ds: Pick<Dataset, 'bells'>, slot: number): [string, string] {
  const b = bellOf(ds, slot);
  if (!b) return [`${slot + 1} пара`, ''];
  return [`${fmtTime(b.h1_start)}-${fmtTime(b.h1_end)}`, `${fmtTime(b.h2_start)}-${fmtTime(b.h2_end)}`];
}

/** Вся пара одной строкой: «8.00–9.35» */
export function bellLabel(ds: Pick<Dataset, 'bells'>, slot: number): string {
  const b = bellOf(ds, slot);
  return b ? `${fmtTime(b.h1_start)}–${fmtTime(b.h2_end)}` : `${slot + 1} пара`;
}

const mins = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/** Проверка сетки: время внутри пары и между парами должно идти по возрастанию. Возвращает текст ошибки или null. */
export function validateBells(rows: Omit<Bell, 'id'>[]): string | null {
  const sorted = [...rows].sort((a, b) => a.slot - b.slot);
  let prev = -1;
  for (const r of sorted) {
    const seq = [r.h1_start, r.h1_end, r.h2_start, r.h2_end];
    if (seq.some((x) => !/^\d{1,2}:\d{2}$/.test(x))) return `Пара ${r.slot + 1}: заполните все четыре времени.`;
    const v = seq.map(mins);
    if (!(v[0] < v[1] && v[1] <= v[2] && v[2] < v[3])) return `Пара ${r.slot + 1}: время должно идти по возрастанию (начало 1-й половины → конец 2-й).`;
    if (v[0] < prev) return `Пара ${r.slot + 1} начинается раньше, чем заканчивается предыдущая.`;
    prev = v[3];
  }
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i].shift < sorted[i - 1].shift) return `Пара ${sorted[i].slot + 1}: первая смена не может идти после второй.`;
  return null;
}
