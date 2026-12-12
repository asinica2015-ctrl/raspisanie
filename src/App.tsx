import { useCallback, useMemo, useRef, useState } from 'react';
import { useDataset, syncLessons } from '@/lib/useDataset';
import { Scheduler } from '@/lib/scheduler';
import type { Mode } from '@/lib/scheduler';
import type { Lesson } from '@/lib/types';
import { weekInfo } from '@/lib/semester';
import Dashboard from '@/components/Dashboard';
import ScheduleGrid from '@/components/ScheduleGrid';
import LogView from '@/components/LogView';
import References from '@/components/References';
import SolverDialog from '@/components/SolverDialog';
import { LayoutDashboard, CalendarDays, ScrollText, Database, Share2, GraduationCap } from 'lucide-react';

type View = 'dash' | 'grid' | 'log' | 'ref' | 'share';

const NAV: { k: View; t: string; icon: typeof LayoutDashboard }[] = [
  { k: 'dash', t: 'Дашборд', icon: LayoutDashboard },
  { k: 'grid', t: 'Расписание', icon: CalendarDays },
  { k: 'log', t: 'Журнал конфликтов', icon: ScrollText },
  { k: 'ref', t: 'Справочники', icon: Database },
  { k: 'share', t: 'Публикация', icon: Share2 },
];

const HISTORY_LIMIT = 40;

export default function App() {
  const { ds, lessons, setLessons, loading, error, refresh, fetchLessons } = useDataset();
  const [view, setView] = useState<View>('dash');
  const [mode, setMode] = useState<Mode>('group');
  const [sel, setSel] = useState('');
  const [generating, setGenerating] = useState(false);
  const [keepPinned, setKeepPinned] = useState(true);
  const [showSolver, setShowSolver] = useState(false);
  const [past, setPast] = useState<Lesson[][]>([]);
  const [future, setFuture] = useState<Lesson[][]>([]);
  const current = useRef<Lesson[]>([]);
  current.current = lessons;

  const semester = useMemo(() => ds.semesters.find((s) => s.is_active) ?? null, [ds.semesters]);

  // Журнал вычисляется из текущего расписания, поэтому остаётся актуальным после любых правок и перезагрузки
  const sch = useMemo(() => {
    const s = new Scheduler(ds, semester);
    s.lessons = lessons;
    s.audit();
    return s;
  }, [ds, semester, lessons]);
  const logs = sch.log;

  const persist = async (prev: Lesson[], next: Lesson[]) => {
    try {
      await syncLessons(prev, next);
    } catch (e) {
      alert('Не удалось сохранить расписание: ' + (e as Error).message);
    }
  };

  /** Любое изменение расписания идёт через эту функцию: запоминает историю и пишет в базу. */
  const applyLessons = useCallback(async (next: Lesson[]) => {
    const prev = current.current;
    setPast((p) => [...p.slice(-(HISTORY_LIMIT - 1)), prev]);
    setFuture([]);
    setLessons(next);
    current.current = next;
    await persist(prev, next);
  }, [setLessons]);

  const undo = async () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    const cur = current.current;
    setPast(past.slice(0, -1));
    setFuture((f) => [cur, ...f]);
    setLessons(prev);
    current.current = prev;
    await persist(cur, prev);
  };

  const redo = async () => {
    const nxt = future[0];
    if (!nxt) return;
    const cur = current.current;
    setFuture(future.slice(1));
    setPast((p) => [...p, cur]);
    setLessons(nxt);
    current.current = nxt;
    await persist(cur, nxt);
  };

  /** Расписание записал сервис: подгружаем его и кладём прежнее в историю (его можно вернуть кнопкой «Отменить»). */
  const onSolved = useCallback(async () => {
    const next = await fetchLessons(semester?.id ?? null);
    const prev = current.current;
    setPast((p) => [...p.slice(-(HISTORY_LIMIT - 1)), prev]);
    setFuture([]);
    setLessons(next);
    current.current = next;
  }, [fetchLessons, semester, setLessons]);

  const generate = () => {
    if (!semester) {
      alert('Сначала создайте и сделайте активным семестр: Справочники → Семестры.');
      return;
    }
    setGenerating(true);
    setTimeout(async () => {
      const s = new Scheduler(ds, semester);
      s.lessons = current.current;
      s.generate({ keepPinned });
      await applyLessons(s.lessons);
      setView('grid');
      setGenerating(false);
    }, 50);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center text-slate-500">
        Загрузка данных…
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="rounded-lg border border-red-300 bg-white p-6 max-w-md text-center">
          <p className="text-red-600 font-medium mb-2">Не удалось загрузить данные</p>
          <p className="text-sm text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  const wk = weekInfo(semester, new Date());
  const semLabel = semester
    ? `${semester.name}${wk ? ` · неделя ${wk.n} (${wk.type === 1 ? 'числитель' : 'знаменатель'})` : ''}`
    : 'Семестр не выбран';

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3 flex-wrap sticky top-0 z-40">
        <div className="flex items-center gap-2 flex-1 min-w-52">
          <GraduationCap className="text-blue-900" size={22} />
          <h1 className="font-semibold text-slate-900">Автоматизированная система составления расписания</h1>
        </div>
        <span className={`text-xs rounded-full px-3 py-1 ${semester ? 'bg-blue-50 text-blue-900' : 'bg-amber-100 text-amber-800'}`}>{semLabel}</span>
      </header>
      <nav className="px-4 pt-3 flex gap-2 flex-wrap print:hidden">
        {NAV.map(({ k, t, icon: Icon }) => (
          <button
            key={k}
            onClick={() => setView(k)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-sm transition-colors ${
              view === k
                ? 'bg-blue-900 text-white font-medium'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Icon size={15} />
            {t}
            {k === 'log' && logs.length > 0 && ` (${logs.length})`}
          </button>
        ))}
      </nav>
      <main className="max-w-[1300px] mx-auto px-4 py-6">
        {view === 'dash' && (
          <Dashboard
            ds={ds}
            sch={sch}
            semester={semester}
            lessonsCount={lessons.length}
            logs={logs}
            onGenerate={generate}
            onSolve={() => setShowSolver(true)}
            generating={generating}
            keepPinned={keepPinned}
            setKeepPinned={setKeepPinned}
          />
        )}
        {view === 'grid' && (
          <ScheduleGrid
            ds={ds}
            sch={sch}
            semester={semester}
            lessons={lessons}
            applyLessons={applyLessons}
            undo={undo}
            redo={redo}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            mode={mode}
            setMode={setMode}
            sel={sel || ds.groups[0]?.id || ''}
            setSel={setSel}
            onGenerate={generate}
            onSolve={() => setShowSolver(true)}
            generating={generating}
            keepPinned={keepPinned}
            setKeepPinned={setKeepPinned}
          />
        )}
        {view === 'log' && <LogView logs={logs} />}
        {view === 'ref' && <References ds={ds} lessons={lessons} refresh={refresh} />}
        {view === 'share' && (
          <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm max-w-2xl">
            <h2 className="font-semibold text-slate-800 mb-3">Публичный просмотр</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Готовое расписание хранится в базе данных, поэтому опубликованная версия сайта показывает его
              любому посетителю. Выберите группу или преподавателя на вкладке «Расписание» и воспользуйтесь
              кнопкой «Поделиться» в карточке публикации, чтобы отправить ссылку студентам — страница
              адаптирована для телефонов.
            </p>
          </div>
        )}
      </main>
      {showSolver && <SolverDialog semester={semester} keepPinned={keepPinned} onClose={() => setShowSolver(false)} onSolved={onSolved} />}
    </div>
  );
}
