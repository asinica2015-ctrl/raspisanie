import { useMemo, useState } from 'react';
import type { Dataset, Lesson, Semester } from '@/lib/types';
import type { Mode, Scheduler } from '@/lib/scheduler';
import { DAYS, WEEK_SHORT } from '@/lib/constants';
import { bellCount, bellLabel, bellShift, hasTwoShifts } from '@/lib/bells';
import { fmtShort } from '@/lib/semester';
import ExportDialog from '@/components/ExportDialog';
import LessonDialog from '@/components/LessonDialog';
import { Cpu, Wand2, Printer, GripHorizontal, AlertTriangle, Undo2, Redo2, Pin, Pencil } from 'lucide-react';

interface Props {
  ds: Dataset;
  sch: Scheduler;
  semester: Semester | null;
  lessons: Lesson[];
  applyLessons: (ls: Lesson[]) => Promise<void>;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  mode: Mode;
  setMode: (m: Mode) => void;
  sel: string;
  setSel: (s: string) => void;
  onGenerate: () => void;
  onSolve: () => void;
  generating: boolean;
  keepPinned: boolean;
  setKeepPinned: (v: boolean) => void;
}

export default function ScheduleGrid({
  ds, sch, semester, lessons, applyLessons, undo, redo, canUndo, canRedo,
  mode, setMode, sel, setSel, onGenerate, onSolve, generating, keepPinned, setKeepPinned,
}: Props) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ day: number; slot: number; ok: boolean; msg: string } | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [weekView, setWeekView] = useState(0);
  const [editing, setEditing] = useState<Lesson | null>(null);

  const ALL = 'all';
  const options = useMemo(() => {
    const list =
      mode === 'group'
        ? ds.groups.map((g) => ({ v: g.id, t: g.name }))
        : mode === 'teacher'
          ? ds.teachers.map((t) => ({ v: t.id, t: t.name }))
          : ds.rooms.map((r) => ({ v: r.id, t: `${r.name} (${r.building})` }));
    const allLabel = mode === 'group' ? 'Все группы' : mode === 'teacher' ? 'Все преподаватели' : 'Все аудитории';
    return [{ v: ALL, t: `★ ${allLabel}` }, ...list];
  }, [mode, ds]);
  const showAll = sel === ALL;

  const firstGroupName = (l: Lesson) => {
    const ld = sch.load(l.load_id);
    return ld ? sch.group(sch.loadGroups(ld)[0])?.name ?? '' : '';
  };

  const visible = (day: number, slot: number) =>
    lessons
      .filter(
        (l) =>
          l.day === day &&
          l.slot === slot &&
          (weekView === 0 || !l.week || l.week === weekView) &&
          (showAll ||
            (mode === 'group'
              ? sch.loadGroups(sch.load(l.load_id)!).includes(sel)
              : mode === 'teacher'
                ? sch.load(l.load_id)?.teacher_id === sel
                : l.room_id === sel))
      )
      .sort((a, b) => firstGroupName(a).localeCompare(firstGroupName(b), 'ru', { numeric: true }));

  const replace = (u: Lesson) => applyLessons(lessons.map((l) => (l.id === u.id ? u : l)));

  const handleDrop = async (day: number, slot: number) => {
    if (!dragId) return;
    const lesson = lessons.find((l) => l.id === dragId);
    setDragId(null);
    setDropHint(null);
    if (!lesson) return;
    const conflicts = sch.conflicts(lesson, day, slot, lesson.room_id);
    if (conflicts.length && !window.confirm(`Конфликт: ${conflicts.join(', ')}. Всё равно переместить?`)) return;
    await replace({ ...lesson, day, slot });
  };

  const totalPairs = bellCount(ds);
  const twoShifts = hasTwoShifts(ds);
  const sel_ = 'border rounded-md px-3 py-2 text-sm bg-white border-slate-300';
  const iconBtn = 'inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-sm transition-colors disabled:opacity-40';

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3 print:hidden">
        <select
          value={mode}
          onChange={(e) => {
            const m = e.target.value as Mode;
            setMode(m);
            setSel(sel === ALL ? ALL : m === 'group' ? ds.groups[0]?.id ?? '' : m === 'teacher' ? ds.teachers[0]?.id ?? '' : ds.rooms[0]?.id ?? '');
          }}
          className={sel_}
        >
          <option value="group">По группам</option>
          <option value="teacher">По преподавателям</option>
          <option value="room">По аудиториям</option>
        </select>
        <select value={sel} onChange={(e) => setSel(e.target.value)} className={sel_}>
          {options.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
        </select>
        <select value={weekView} onChange={(e) => setWeekView(+e.target.value)} className={sel_} title="Какую неделю показывать">
          <option value={0}>Все недели</option>
          <option value={1}>Числитель</option>
          <option value={2}>Знаменатель</option>
        </select>
        <button
          onClick={onGenerate}
          disabled={generating}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 hover:bg-blue-800 text-white px-4 py-2 text-sm font-medium disabled:opacity-60 transition-colors"
        >
          <Wand2 size={15} />
          {generating ? 'Идёт расчёт…' : 'Сгенерировать'}
        </button>
        <button onClick={onSolve} className={iconBtn} title="Точный расчёт на сервере (OR-Tools CP-SAT)">
          <Cpu size={15} />
          Точный расчёт
        </button>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          <input type="checkbox" checked={keepPinned} onChange={(e) => setKeepPinned(e.target.checked)} />
          держать закреплённые
        </label>
        <button onClick={undo} disabled={!canUndo} className={iconBtn} title="Отменить"><Undo2 size={15} /></button>
        <button onClick={redo} disabled={!canRedo} className={iconBtn} title="Повторить"><Redo2 size={15} /></button>
        <button onClick={() => setShowExport(true)} className={iconBtn}>
          <Printer size={15} />
          Экспорт (Excel / PDF)
        </button>
      </div>

      <p className="text-sm text-slate-500 mb-3 print:hidden">
        Перетащите пару в другую ячейку: зелёная рамка — можно, красная — конфликт (занят преподаватель, группа или аудитория, не хватает мест, не тот тип аудитории, не смена группы или у группы появится «окно»). Значок кнопки закрепляет пару, карандаш открывает настройки (недели, аудитория, дата начала).
      </p>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        <table className="border-collapse w-full text-xs">
          <thead>
            <tr>
              <th className="border border-slate-200 bg-slate-50 p-2 w-24"></th>
              {DAYS.map((d) => (
                <th key={d} className="border border-slate-200 bg-slate-50 p-2 font-semibold text-sm">{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: totalPairs }, (_, s) => (
              <tr key={s}>
                <td className="border border-slate-200 bg-slate-50 p-2 text-slate-500 whitespace-nowrap">
                  <b className="text-slate-700">{s + 1} пара</b>
                  <br />
                  {bellLabel(ds, s)}
                  {twoShifts && <><br /><span className="text-xs">{bellShift(ds, s)} смена</span></>}
                </td>
                {DAYS.map((_, d) => (
                  <td
                    key={d}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (!dragId) return;
                      const lesson = lessons.find((l) => l.id === dragId);
                      if (!lesson) return;
                      const c = sch.conflicts(lesson, d, s, lesson.room_id);
                      setDropHint({ day: d, slot: s, ok: !c.length, msg: c.join('; ') });
                    }}
                    onDragLeave={() => setDropHint(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDrop(d, s);
                    }}
                    className={`border border-slate-200 align-top p-1 min-w-44 min-h-20 transition-colors ${
                      dropHint?.day === d && dropHint?.slot === s
                        ? dropHint.ok
                          ? 'outline outline-2 outline-green-600 bg-green-50'
                          : 'outline outline-2 outline-red-500 bg-red-50'
                        : ''
                    }`}
                  >
                    {visible(d, s).map((l) => {
                      const ld = sch.load(l.load_id);
                      const t = ld ? sch.loadTeacher(ld) : undefined;
                      const r = sch.room(l.room_id);
                      const bad = sch.conflicts(l, l.day, l.slot, l.room_id).length;
                      return (
                        <div
                          key={l.id}
                          draggable
                          onDragStart={() => setDragId(l.id)}
                          onDragEnd={() => { setDragId(null); setDropHint(null); }}
                          onDoubleClick={() => setEditing(l)}
                          className={`rounded p-1.5 mb-1 cursor-grab active:cursor-grabbing border-l-4 bg-blue-50 hover:bg-blue-100 transition-colors ${
                            bad ? 'outline outline-1 outline-red-400' : 'border-blue-900'
                          } ${l.subgroup ? 'border-l-violet-500' : ''} ${l.week ? 'border-l-amber-500' : ''}`}
                        >
                          <div className="font-semibold leading-tight flex items-start gap-1">
                            <GripHorizontal size={12} className="shrink-0 mt-0.5 text-slate-400" />
                            <span className="flex-1">{sch.lessonName(l)}</span>
                            <button
                              type="button"
                              title={l.pinned ? 'Открепить' : 'Закрепить'}
                              onClick={() => replace({ ...l, pinned: !l.pinned })}
                              className={l.pinned ? 'text-blue-900' : 'text-slate-300 hover:text-slate-500'}
                            ><Pin size={12} /></button>
                            <button type="button" title="Настройки пары" onClick={() => setEditing(l)} className="text-slate-300 hover:text-slate-500"><Pencil size={12} /></button>
                          </div>
                          {(mode !== 'teacher' || showAll) && <div className="text-slate-600">{t?.name}</div>}
                          {(mode !== 'group' || showAll) && (
                            <div className="text-slate-600">
                              {sch.loadGroups(ld!).map((g) => sch.group(g)?.name).join(', ')}
                            </div>
                          )}
                          <div className="text-slate-500">
                            ауд. {r?.name ?? '—'}
                            {l.subgroup ? ` · подгр. ${l.subgroup}` : ''}
                            {l.week ? ` · ${WEEK_SHORT[l.week]}` : ''}
                            {l.starts_from ? ` · с ${fmtShort(l.starts_from)}` : ''}
                          </div>
                        </div>
                      );
                    })}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center gap-4 flex-wrap text-sm text-slate-500 print:hidden">
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm border-l-4 border-blue-900 bg-blue-50 inline-block"></span>обычная пара</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm border-l-4 border-violet-500 bg-blue-50 inline-block"></span>подгруппа</span>
        <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm border-l-4 border-amber-500 bg-blue-50 inline-block"></span>числитель / знаменатель</span>
        {lessons.some((l) => sch.conflicts(l, l.day, l.slot, l.room_id).length) && (
          <span className="inline-flex items-center gap-1 text-red-600"><AlertTriangle size={14} /> есть конфликты</span>
        )}
      </div>

      {showExport && (
        <ExportDialog ds={ds} lessons={lessons} semester={semester} initialGroupId={mode === 'group' ? sel : undefined} onClose={() => setShowExport(false)} />
      )}
      {editing && (
        <LessonDialog
          lesson={editing}
          ds={ds}
          sch={sch}
          onClose={() => setEditing(null)}
          onSave={(u) => { setEditing(null); replace(u); }}
          onDelete={(u) => { setEditing(null); applyLessons(lessons.filter((l) => l.id !== u.id)); }}
        />
      )}
    </div>
  );
}
