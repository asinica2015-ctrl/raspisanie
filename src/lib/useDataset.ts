import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import type { Dataset, Lesson, Semester } from './types';

export function useDataset() {
  const [ds, setDs] = useState<Dataset>({
    semesters: [], bells: [], faculties: [], groups: [], teachers: [], rooms: [], subjects: [], loads: [],
  });
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    const [sem, bel, f, g, t, r, s, l, les] = await Promise.all([
      supabase.from('semesters').select('*').order('start_date'),
      supabase.from('bells').select('*').order('slot'),
      supabase.from('faculties').select('*'),
      supabase.from('groups').select('*'),
      supabase.from('teachers').select('*'),
      supabase.from('rooms').select('*'),
      supabase.from('subjects').select('*'),
      supabase.from('loads').select('*'),
      supabase.from('lessons').select('*'),
    ]);
    const errs = [sem, bel, f, g, t, r, s, l, les].find((x) => x.error);
    if (errs?.error) {
      setError(errs.error.message);
      setLoading(false);
      return;
    }
    const semesters = (sem.data as Semester[]) ?? [];
    const active = semesters.find((x) => x.is_active) ?? null;
    setDs({
      semesters,
      bells: (bel.data as Dataset['bells']) ?? [],
      faculties: (f.data as Dataset['faculties']) ?? [],
      groups: (g.data as Dataset['groups']) ?? [],
      teachers: (t.data as Dataset['teachers']) ?? [],
      rooms: (r.data as Dataset['rooms']) ?? [],
      subjects: (s.data as Dataset['subjects']) ?? [],
      loads: (l.data as Dataset['loads']) ?? [],
    });
    // Показываем занятия активного семестра (и «безсеместровые» старые записи)
    setLessons(((les.data as Lesson[]) ?? []).filter((x) => !x.semester_id || x.semester_id === active?.id));
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  /** Только занятия (после внешнего расчёта на сервере). */
  const fetchLessons = useCallback(async (semesterId: string | null): Promise<Lesson[]> => {
    const { data, error: e } = await supabase.from('lessons').select('*');
    if (e) throw new Error(e.message);
    return ((data as Lesson[]) ?? []).filter((x) => !x.semester_id || x.semester_id === semesterId);
  }, []);

  return { ds, lessons, setLessons, loading, error, refresh, fetchLessons };
}

const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/** Записывает в базу только разницу между двумя состояниями расписания. */
export async function syncLessons(prev: Lesson[], next: Lesson[]) {
  const prevMap = new Map(prev.map((l) => [l.id, l]));
  const nextIds = new Set(next.map((l) => l.id));
  const del = prev.filter((l) => !nextIds.has(l.id)).map((l) => l.id);
  const up = next.filter((l) => {
    const p = prevMap.get(l.id);
    return !p || JSON.stringify(p) !== JSON.stringify(l);
  });
  for (const c of chunk(del, 200)) {
    const { error } = await supabase.from('lessons').delete().in('id', c);
    if (error) throw error;
  }
  for (const c of chunk(up, 500)) {
    const { error } = await supabase.from('lessons').upsert(c, { onConflict: 'id' });
    if (error) throw error;
  }
}
