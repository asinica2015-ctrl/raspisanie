import type { Dataset, Semester } from '@/lib/types';
import type { Scheduler } from '@/lib/scheduler';
import { fmtPeriod } from '@/lib/semester';
import { Cpu, RefreshCw, CheckCircle2, AlertOctagon, Building2, Users, DoorOpen, BookOpen, ClipboardList, Gauge, Pin } from 'lucide-react';

interface Props {
  ds: Dataset;
  sch: Scheduler;
  semester: Semester | null;
  lessonsCount: number;
  logs: { kind: 'error' | 'warning'; message: string }[];
  onGenerate: () => void;
  onSolve: () => void;
  generating: boolean;
  keepPinned: boolean;
  setKeepPinned: (v: boolean) => void;
}

export default function Dashboard({ ds, sch, semester, lessonsCount, logs, onGenerate, onSolve, generating, keepPinned, setKeepPinned }: Props) {
  const total = sch.totalExpected();
  const placed = lessonsCount;
  const pct = total ? Math.min(100, Math.round((placed / total) * 100)) : 0;
  const errors = logs.filter((l) => l.kind === 'error');
  const warnings = logs.filter((l) => l.kind === 'warning').length;
  const pinned = sch.lessons.filter((l) => l.pinned).length;

  const cards = [
    { icon: Building2, label: 'Факультеты', v: ds.faculties.length },
    { icon: Users, label: 'Группы', v: ds.groups.length },
    { icon: Users, label: 'Преподаватели', v: ds.teachers.length },
    { icon: DoorOpen, label: 'Аудитории', v: ds.rooms.length },
    { icon: BookOpen, label: 'Дисциплины', v: ds.subjects.length },
    { icon: ClipboardList, label: 'Нагрузка', v: ds.loads.length },
    { icon: Gauge, label: 'Занятий в неделю', v: `${placed}/${total}` },
  ];

  const hours = ds.teachers.map((t) => {
    const h = sch.lessons
      .filter((l) => sch.load(l.load_id)?.teacher_id === t.id)
      .reduce((a, l) => a + (l.week ? 0.5 : 1) * 2 * sch.weeks, 0);
    return { t, h: Math.round(h) };
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {cards.map(({ icon: Icon, label, v }) => (
          <div key={label} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2 text-slate-500 text-xs mb-1">
              <Icon size={14} /> {label}
            </div>
            <div className="text-2xl font-semibold text-blue-900">{v}</div>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-800 mb-1">Заполненность расписания</h2>
        <p className="text-xs text-slate-500 mb-2">
          {semester ? `${semester.name}, ${fmtPeriod(semester)}, ${sch.weeks} нед.` : 'Семестр не выбран — создайте его в Справочники → Семестры'}
        </p>
        <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ${pct === 100 ? 'bg-green-600' : 'bg-blue-900'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="text-sm text-slate-500 mt-1">
          {pct}% занятий размещено{warnings ? ` · предупреждений: ${warnings}` : ''}
        </div>
        <div className="mt-4 flex items-center gap-4 flex-wrap">
          <button
            onClick={onGenerate}
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-md bg-blue-900 hover:bg-blue-800 text-white px-4 py-2 text-sm font-medium disabled:opacity-60 transition-colors"
          >
            <RefreshCw size={15} className={generating ? 'animate-spin' : ''} />
            {generating ? 'Идёт расчёт…' : 'Сгенерировать расписание'}
          </button>
          <button
            onClick={onSolve}
            className="inline-flex items-center gap-2 rounded-md border border-blue-900 text-blue-900 hover:bg-blue-50 px-4 py-2 text-sm font-medium transition-colors"
            title="Точный расчёт на сервере (OR-Tools CP-SAT)"
          >
            <Cpu size={15} /> Точный расчёт
          </button>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={keepPinned} onChange={(e) => setKeepPinned(e.target.checked)} />
            <Pin size={13} /> Сохранить закреплённые пары ({pinned})
          </label>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-800 mb-3">Нерешённые конфликты</h2>
        {errors.length === 0 ? (
          <p className="flex items-center gap-2 text-green-700">
            <CheckCircle2 size={16} />
            Жёстких конфликтов нет
            {!placed && ' (расписание ещё не сформировано)'}
          </p>
        ) : (
          <ul className="space-y-1">
            {errors.map((e, i) => (
              <li key={i} className="flex items-start gap-2 text-red-600 text-sm">
                <AlertOctagon size={15} className="shrink-0 mt-0.5" />
                {e.message}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-800 mb-1">Нагрузка преподавателей</h2>
        <p className="text-xs text-slate-500 mb-3">Академические часы за семестр ({sch.weeks} нед., пара = 2 ч.; чередующиеся недели считаются через одну).</p>
        <div className="grid md:grid-cols-2 gap-x-8 gap-y-2">
          {hours.map(({ t, h }) => {
            const over = h > t.hours;
            const w = t.hours ? Math.min(100, Math.round((h / t.hours) * 100)) : 0;
            return (
              <div key={t.id} className="text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-700">{t.name}</span>
                  <span className={over ? 'text-red-600 font-medium' : 'text-slate-500'}>{h} / {t.hours} ч.</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden mt-1">
                  <div className={`h-full ${over ? 'bg-red-500' : 'bg-blue-900'}`} style={{ width: `${w}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
