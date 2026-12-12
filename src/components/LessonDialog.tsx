import { useState } from 'react';
import type { Lesson, Dataset } from '@/lib/types';
import type { Scheduler } from '@/lib/scheduler';
import { DAYS, WEEK_NAMES } from '@/lib/constants';
import { bellCount, bellLabel } from '@/lib/bells';
import { Trash2 } from 'lucide-react';

interface Props {
  lesson: Lesson;
  ds: Dataset;
  sch: Scheduler;
  onSave: (l: Lesson) => void;
  onDelete: (l: Lesson) => void;
  onClose: () => void;
}

export default function LessonDialog({ lesson, ds, sch, onSave, onDelete, onClose }: Props) {
  const [f, setF] = useState<Lesson>({ ...lesson });
  const ld = sch.load(lesson.load_id);
  const t = ld ? sch.loadTeacher(ld) : undefined;
  const conflicts = sch.conflicts(f, f.day, f.slot, f.room_id);
  const input = 'border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white';
  const lbl = 'block text-xs font-medium text-slate-500 mb-1';
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5 space-y-3 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div>
          <h3 className="font-semibold text-slate-800">{sch.lessonName(lesson)}</h3>
          <p className="text-xs text-slate-500">{t?.name}{lesson.subgroup ? ` · подгруппа ${lesson.subgroup}` : ''}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>День</label>
            <select className={input} value={f.day} onChange={(e) => setF({ ...f, day: +e.target.value })}>
              {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </select>
          </div>
          <div><label className={lbl}>Пара</label>
            <select className={input} value={f.slot} onChange={(e) => setF({ ...f, slot: +e.target.value })}>
              {Array.from({ length: bellCount(ds) }, (_, i) => <option key={i} value={i}>{i + 1} ({bellLabel(ds, i)})</option>)}
            </select>
          </div>
        </div>
        <div><label className={lbl}>Аудитория</label>
          <select className={input} value={f.room_id ?? ''} onChange={(e) => setF({ ...f, room_id: e.target.value || null })}>
            <option value="">—</option>
            {ds.rooms.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.building} · {r.capacity} мест · {r.type}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Недели</label>
            <select className={input} value={f.week} onChange={(e) => setF({ ...f, week: +e.target.value })}>
              {Object.entries(WEEK_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div><label className={lbl}>Начиная с даты (необязательно)</label>
            <input type="date" className={input} value={f.starts_from ?? ''} onChange={(e) => setF({ ...f, starts_from: e.target.value || null })} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} />
          Закрепить (не двигать при повторной генерации)
        </label>
        {conflicts.length > 0 && <p className="text-sm text-red-600">Конфликт: {conflicts.join(', ')}</p>}
        <div className="flex justify-between gap-2 pt-1">
          <button onClick={() => { if (window.confirm('Удалить эту пару из расписания?')) onDelete(lesson); }}
            className="inline-flex items-center gap-1 rounded-md border border-red-300 text-red-600 px-3 py-2 text-sm hover:bg-red-50"><Trash2 size={14} /> Удалить</button>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">Отмена</button>
            <button onClick={() => onSave(f)} className="rounded-md bg-blue-900 hover:bg-blue-800 text-white px-4 py-2 text-sm font-medium">Сохранить</button>
          </div>
        </div>
      </div>
    </div>
  );
}
