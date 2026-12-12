import { supabase } from './supabase';

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancel_requested' | 'cancelled';

export interface SolverResult {
  status?: string;
  placed?: number;
  total?: number;
  objective?: number;
  bound?: number;
  seconds?: number;
  saved?: number;
  cancelled?: boolean;
  unplaced?: string[];
}

export interface SolverJob {
  id: string;
  semester_id: string | null;
  status: JobStatus;
  time_limit: number;
  keep_pinned: boolean;
  progress: string;
  result: SolverResult | null;
  error: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export const solverUrl: string = ((import.meta.env.VITE_SOLVER_URL as string | undefined) ?? '').replace(/\/$/, '');
export const isFinished = (s: JobStatus) => s === 'done' || s === 'failed' || s === 'cancelled';

/** Будит сервис на Render (на бесплатном тарифе он засыпает). Ответ не нужен, поэтому no-cors. */
export async function wakeSolver() {
  if (!solverUrl) return;
  try { await fetch(`${solverUrl}/health`, { mode: 'no-cors' }); } catch { /* сервис просыпается */ }
}

export async function enqueueJob(semesterId: string | null, timeLimit: number, keepPinned: boolean): Promise<SolverJob> {
  const { data, error } = await supabase
    .from('solver_jobs')
    .insert({ semester_id: semesterId, time_limit: timeLimit, keep_pinned: keepPinned })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as SolverJob;
}

export async function getJob(id: string): Promise<SolverJob | null> {
  const { data, error } = await supabase.from('solver_jobs').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as SolverJob) ?? null;
}

/** Последняя ещё не завершённая задача (чтобы окно можно было закрыть и открыть заново). */
export async function latestActiveJob(): Promise<SolverJob | null> {
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { data } = await supabase
    .from('solver_jobs')
    .select('*')
    .in('status', ['queued', 'running', 'cancel_requested'])
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(1);
  return (data?.[0] as SolverJob) ?? null;
}

export async function requestCancel(id: string) {
  const { error } = await supabase.from('solver_jobs').update({ status: 'cancel_requested' }).eq('id', id);
  if (error) throw new Error(error.message);
}
