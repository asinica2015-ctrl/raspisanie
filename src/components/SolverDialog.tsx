import { useCallback, useEffect, useRef, useState } from 'react';
import type { Semester } from '@/lib/types';
import { enqueueJob, getJob, isFinished, latestActiveJob, requestCancel, solverUrl, wakeSolver, type SolverJob } from '@/lib/solver';
import { Cpu, Loader2, Square, X, CheckCircle2, AlertOctagon } from 'lucide-react';

interface Props {
  semester: Semester | null;
  keepPinned: boolean;
  onClose: () => void;
  onSolved: () => Promise<void>;
}

const LIMITS = [
  { v: 30, t: '30 секунд' },
  { v: 60, t: '1 минута' },
  { v: 180, t: '3 минуты' },
  { v: 600, t: '10 минут' },
  { v: 1800, t: '30 минут' },
];

export default function SolverDialog({ semester, keepPinned, onClose, onSolved }: Props) {
  const [limit, setLimit] = useState(60);
  const [job, setJob] = useState<SolverJob | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [applied, setApplied] = useState(false);
  const appliedFor = useRef<string | null>(null);

  useEffect(() => { latestActiveJob().then((j) => j && setJob(j)).catch(() => undefined); }, []);

  const poll = useCallback(async (id: string) => {
    try {
      const j = await getJob(id);
      if (j) setJob(j);
    } catch (e) { setErr((e as Error).message); }
  }, []);

  // опрос статуса и «будильник» для сервиса, пока задача не завершилась
  useEffect(() => {
    if (!job || isFinished(job.status)) return;
    const t1 = setInterval(() => { poll(job.id); setNow(Date.now()); }, 2000);
    const t2 = setInterval(wakeSolver, 15000);
    return () => { clearInterval(t1); clearInterval(t2); };
  }, [job, poll]);

  // как только задача завершилась успешно — подгружаем новое расписание
  useEffect(() => {
    if (job?.status === 'done' && appliedFor.current !== job.id) {
      appliedFor.current = job.id;
      onSolved().then(() => setApplied(true)).catch((e) => setErr((e as Error).message));
    }
  }, [job, onSolved]);

  const start = async () => {
    setErr(null);
    setApplied(false);
    try {
      await wakeSolver();
      setJob(await enqueueJob(semester?.id ?? null, limit, keepPinned));
    } catch (e) { setErr((e as Error).message); }
  };

  const stop = async () => {
    if (!job) return;
    try { await requestCancel(job.id); await poll(job.id); } catch (e) { setErr((e as Error).message); }
  };

  const running = !!job && !isFinished(job.status);
  const elapsed = job ? Math.max(0, Math.round((now - new Date(job.created_at).getTime()) / 1000)) : 0;
  const r = job?.result;
  const waitingLong = job?.status === 'queued' && elapsed > 45;

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={() => !running && onClose()}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-800 flex items-center gap-2"><Cpu size={18} className="text-blue-900" /> Точный расчёт (OR-Tools CP-SAT)</h3>
            <p className="text-xs text-slate-500 mt-1">Решатель на сервере ищет расписание без накладок и без окон у групп с минимальным числом нарушений пожеланий. Он стартует с текущего расписания и только улучшает его.</p>
          </div>
          <button onClick={onClose} aria-label="Закрыть" className="text-slate-400 hover:text-slate-600"><X size={18} /></button>
        </div>

        {!semester && <p className="text-sm text-amber-700 bg-amber-50 rounded-md p-3">Нет активного семестра: Справочники → Семестры.</p>}
        {!solverUrl && <p className="text-xs text-slate-500 bg-slate-50 rounded-md p-3">Адрес сервиса (VITE_SOLVER_URL) не задан. Задача всё равно встанет в очередь, и работающий сервис возьмёт её сам.</p>}

        {!job || isFinished(job.status) ? (
          <>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Лимит времени расчёта</label>
              <select value={limit} onChange={(e) => setLimit(+e.target.value)} className="border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white">
                {LIMITS.map((l) => <option key={l.v} value={l.v}>{l.t}</option>)}
              </select>
              <p className="text-xs text-slate-500 mt-1">Чем больше данных, тем дольше нужен расчёт. {keepPinned ? 'Закреплённые пары останутся на местах.' : 'Закреплённые пары будут пересчитаны.'}</p>
            </div>
            <button onClick={start} disabled={!semester} className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-blue-900 hover:bg-blue-800 text-white px-4 py-2.5 text-sm font-medium disabled:opacity-50">
              <Cpu size={15} /> Запустить расчёт
            </button>
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm text-slate-700">
              <Loader2 size={16} className="animate-spin text-blue-900" />
              {job.status === 'queued' && 'В очереди, ждём сервис…'}
              {job.status === 'running' && 'Идёт расчёт…'}
              {job.status === 'cancel_requested' && 'Останавливаем, сохраняем лучшее найденное…'}
              <span className="ml-auto text-slate-500">{elapsed} с из {job.time_limit}</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full bg-blue-900 transition-all" style={{ width: `${Math.min(100, (elapsed / job.time_limit) * 100)}%` }} />
            </div>
            {job.progress && <p className="text-xs text-slate-500">{job.progress}</p>}
            {waitingLong && <p className="text-xs text-amber-700 bg-amber-50 rounded-md p-2">Сервис долго не берёт задачу. На бесплатном тарифе Render он просыпается около минуты; если не стартует, проверьте адрес /health и ключ SUPABASE_SERVICE_KEY.</p>}
            <button onClick={stop} disabled={job.status === 'cancel_requested'} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 hover:bg-slate-50 px-3 py-2 text-sm disabled:opacity-50">
              <Square size={13} /> Остановить и взять лучшее
            </button>
          </div>
        )}

        {job?.status === 'done' && r && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm space-y-1">
            <p className="flex items-center gap-2 font-medium text-green-800"><CheckCircle2 size={16} /> {applied ? 'Расписание обновлено' : 'Загружаем расписание…'}</p>
            <p className="text-slate-700">Размещено {r.placed} из {r.total} занятий · {r.status === 'OPTIMAL' ? 'найдено оптимальное решение' : 'лучшее найденное решение'} · {r.seconds} с{r.cancelled ? ' (остановлено вручную)' : ''}</p>
            {typeof r.objective === 'number' && <p className="text-xs text-slate-500">Штраф по пожеланиям: {r.objective.toFixed(1)}{typeof r.bound === 'number' ? ` (нижняя оценка ${r.bound.toFixed(1)})` : ''}. Результат можно отменить кнопкой «Отменить» на вкладке «Расписание».</p>}
            {!!r.unplaced?.length && (
              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer">Не размещено: {r.unplaced.length}</summary>
                <ul className="list-disc pl-5 mt-1 space-y-0.5">{r.unplaced.slice(0, 10).map((u, i) => <li key={i}>{u}</li>)}</ul>
              </details>
            )}
          </div>
        )}
        {job?.status === 'failed' && (
          <p className="flex items-start gap-2 text-sm text-red-700 bg-red-50 rounded-md p-3"><AlertOctagon size={16} className="shrink-0 mt-0.5" /> Расчёт не удался: {job.error ?? 'неизвестная ошибка'}. Расписание не изменилось.</p>
        )}
        {job?.status === 'cancelled' && <p className="text-sm text-slate-600 bg-slate-50 rounded-md p-3">Задача отменена до запуска.</p>}
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </div>
  );
}
