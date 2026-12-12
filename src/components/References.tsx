import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Dataset, Lesson, TableKey } from '@/lib/types';
import { DAYS, ROOM_TYPES, TYPE_NAMES, WEEK_NAMES } from '@/lib/constants';
import { fmtPeriod, semesterWeeks } from '@/lib/semester';
import BellsEditor from '@/components/BellsEditor';
import { bellCount } from '@/lib/bells';
import { Pencil, Trash2, Plus } from 'lucide-react';

interface Props {
  ds: Dataset;
  lessons: Lesson[];
  refresh: () => Promise<void>;
}

const TABS: { k: TableKey; t: string }[] = [
  { k: 'teachers', t: 'Преподаватели' },
  { k: 'groups', t: 'Группы' },
  { k: 'rooms', t: 'Аудитории' },
  { k: 'faculties', t: 'Факультеты' },
  { k: 'subjects', t: 'Дисциплины' },
  { k: 'loads', t: 'Нагрузка' },
  { k: 'semesters', t: 'Семестры' },
  { k: 'bells', t: 'Звонки' },
];

export default function References({ ds, lessons, refresh }: Props) {
  const [tab, setTab] = useState<TableKey>('teachers');
  const [editing, setEditing] = useState<Record<string, unknown> | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);

  const remove = async (table: TableKey, id: string) => {
    if (!window.confirm('Удалить запись?')) return;
    setBusy(true);
    const { error } = await supabase.from(table).delete().eq('id', id);
    setBusy(false);
    if (error) {
      alert('Не удалось удалить: ' + error.message);
      return;
    }
    await refresh();
  };

  const save = async (row: Record<string, unknown>) => {
    setBusy(true);
    if (tab === 'semesters' && row.is_active) {
      const keep = (row.id as string | undefined) ?? '00000000-0000-0000-0000-000000000000';
      await supabase.from('semesters').update({ is_active: false }).neq('id', keep);
    }
    const { error } = editing && !isNew && 'id' in editing
      ? await supabase.from(tab).update(row).eq('id', (editing as { id: string }).id)
      : await supabase.from(tab).insert(row);
    setBusy(false);
    if (error) {
      alert('Не удалось сохранить: ' + error.message);
      return;
    }
    setEditing(null);
    await refresh();
  };

  const th = 'border border-slate-200 bg-slate-50 p-2 text-left font-semibold';
  const td = 'border border-slate-200 p-2 align-top';
  const btn = 'inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50 transition-colors';

  const editBtn = (row: object) => (
    <>
      <button className={btn} onClick={() => { setEditing({ ...row }); setIsNew(false); }}>
        <Pencil size={12} /> Изм.
      </button>{' '}
      <button className={btn} disabled={busy} onClick={() => remove(tab, (row as { id: string }).id)}>
        <Trash2 size={12} /> Удал.
      </button>
    </>
  );

  const dayList = (d: number[] | null | undefined) =>
    d && d.length ? d.map((x) => DAYS[x]).join(', ') : '—';

  let body: React.ReactNode;
  if (tab === 'teachers') {
    body = (
      <table className="border-collapse w-full text-sm">
        <thead><tr><th className={th}>ФИО</th><th className={th}>Звание</th><th className={th}>Каф.</th><th className={th}>Часов</th><th className={th}>Желат. дни</th><th className={th}>Нежелат.</th><th className={th}>Без окон</th><th className={th}>Макс/день</th><th className={th}>Пары</th><th className={th}></th></tr></thead>
        <tbody>
          {ds.teachers.map((t) => (
            <tr key={t.id}>
              <td className={td}>{t.name}</td><td className={td}>{t.title}</td><td className={td}>{t.dept}</td>
              <td className={td}>{t.hours}</td><td className={td}>{dayList(t.pref_days)}</td><td className={td}>{dayList(t.avoid_days)}</td>
              <td className={td}>{t.no_gaps ? 'да' : 'нет'}</td><td className={td}>{t.max_per_day}</td>
              <td className={td}>{(t.pref_slots?.length || t.avoid_slots?.length) ? `+${t.pref_slots?.length ?? 0} / −${t.avoid_slots?.length ?? 0}` : '—'}</td>
              <td className={td + ' whitespace-nowrap'}>{editBtn(t)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (tab === 'groups') {
    body = (
      <table className="border-collapse w-full text-sm">
        <thead><tr><th className={th}>Группа</th><th className={th}>Курс</th><th className={th}>Факультет</th><th className={th}>Студентов</th><th className={th}>Поток</th><th className={th}>Смена</th><th className={th}></th></tr></thead>
        <tbody>
          {ds.groups.map((g) => (
            <tr key={g.id}>
              <td className={td}>{g.name}</td><td className={td}>{g.course}</td>
              <td className={td}>{ds.faculties.find((f) => f.id === g.faculty_id)?.short_name ?? '—'}</td>
              <td className={td}>{g.students}</td><td className={td}>{g.flow}</td><td className={td}>{g.shift ? `${g.shift}-я` : 'любая'}</td>
              <td className={td + ' whitespace-nowrap'}>{editBtn(g)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (tab === 'rooms') {
    body = (
      <table className="border-collapse w-full text-sm">
        <thead><tr><th className={th}>Ауд.</th><th className={th}>Корпус</th><th className={th}>Мест</th><th className={th}>Тип</th><th className={th}></th></tr></thead>
        <tbody>
          {ds.rooms.map((r) => (
            <tr key={r.id}>
              <td className={td}>{r.name}</td><td className={td}>{r.building}</td><td className={td}>{r.capacity}</td><td className={td}>{r.type}</td>
              <td className={td + ' whitespace-nowrap'}>{editBtn(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (tab === 'faculties') {
    body = (
      <table className="border-collapse w-full text-sm">
        <thead><tr><th className={th}>Название</th><th className={th}>Сокр.</th><th className={th}></th></tr></thead>
        <tbody>
          {ds.faculties.map((f) => (
            <tr key={f.id}>
              <td className={td}>{f.name}</td><td className={td}>{f.short_name}</td>
              <td className={td + ' whitespace-nowrap'}>{editBtn(f)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (tab === 'subjects') {
    body = (
      <table className="border-collapse w-full text-sm">
        <thead><tr><th className={th}>Дисциплина</th><th className={th}>Тип</th><th className={th}>Аудитория</th><th className={th}>Пар/нед.</th><th className={th}></th></tr></thead>
        <tbody>
          {ds.subjects.map((s) => (
            <tr key={s.id}>
              <td className={td}>{s.name}</td><td className={td}>{TYPE_NAMES[s.type] ?? s.type}</td>
              <td className={td}>{s.room_need || 'обычная'}</td><td className={td}>{s.per_week}</td>
              <td className={td + ' whitespace-nowrap'}>{editBtn(s)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else if (tab === 'semesters') {
    body = (
      <table className="border-collapse w-full text-sm">
        <thead><tr><th className={th}>Название</th><th className={th}>Год</th><th className={th}>Период</th><th className={th}>Недель</th><th className={th}>Первая неделя</th><th className={th}>Активный</th><th className={th}></th></tr></thead>
        <tbody>
          {ds.semesters.map((x) => (
            <tr key={x.id}>
              <td className={td}>{x.name}</td><td className={td}>{x.year}</td><td className={td}>{fmtPeriod(x)}</td>
              <td className={td}>{semesterWeeks(x)}</td><td className={td}>{x.first_week === 2 ? 'знаменатель' : 'числитель'}</td>
              <td className={td}>{x.is_active ? '✔' : ''}</td>
              <td className={td + ' whitespace-nowrap'}>{editBtn(x)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  } else {
    body = (
      <table className="border-collapse w-full text-sm">
        <thead><tr><th className={th}>Преподаватель</th><th className={th}>Предмет</th><th className={th}>Группы (поток)</th><th className={th}>Подгр.</th><th className={th}>Недели</th><th className={th}></th></tr></thead>
        <tbody>
          {ds.loads.map((l) => {
            const s = ds.subjects.find((x) => x.id === l.subject_id);
            return (
              <tr key={l.id}>
                <td className={td}>{ds.teachers.find((t) => t.id === l.teacher_id)?.name ?? '—'}</td>
                <td className={td}>{s ? `${s.name} (${TYPE_NAMES[s.type] ?? s.type})` : '—'}</td>
                <td className={td}>{(l.group_ids ?? []).map((g) => ds.groups.find((x) => x.id === g)?.name).filter(Boolean).join(', ')}</td>
                <td className={td}>{l.subgroups ? '2' : '—'}</td>
                <td className={td}>{l.week_pattern ? WEEK_NAMES[l.week_pattern] : 'каждая'}</td>
                <td className={td + ' whitespace-nowrap'}>{editBtn(l)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-4">
        {TABS.map(({ k, t }) => (
          <button
            key={k}
            onClick={() => { setTab(k); setEditing(null); }}
            className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
              tab === k ? 'bg-blue-900 text-white' : 'border border-slate-300 bg-white hover:bg-slate-50'
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
        {tab === 'bells' ? <BellsEditor ds={ds} lessons={lessons} refresh={refresh} /> : body}
      </div>
      {tab !== 'bells' && (
        <button
          onClick={() => { setEditing({}); setIsNew(true); }}
          className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-blue-900 hover:bg-blue-800 text-white px-4 py-2 text-sm font-medium transition-colors"
        >
          <Plus size={15} /> Добавить
        </button>
      )}
      {editing && (
        <EditModal
          tab={tab}
          ds={ds}
          initial={editing}
          isNew={isNew}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}
    </div>
  );
}

function EditModal({
  tab, ds, initial, isNew, busy, onClose, onSave,
}: {
  tab: TableKey;
  ds: Dataset;
  initial: Record<string, unknown>;
  isNew: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (row: Record<string, unknown>) => void;
}) {
  const [form, setForm] = useState<Record<string, unknown>>({ ...initial });
  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }));
  const input = 'border border-slate-300 rounded-md px-3 py-2 text-sm w-full bg-white';
  const lbl = 'block text-xs font-medium text-slate-500 mb-1';

  const toggleDay = (k: 'pref_days' | 'avoid_days', d: number) => {
    const cur: number[] = (form[k] as number[]) ?? [];
    set(k, cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]);
  };

  const cycleSlot = (d: number, sl: number) => {
    const key = `${d}:${sl}`;
    const pref = (form.pref_slots as string[]) ?? [];
    const avoid = (form.avoid_slots as string[]) ?? [];
    if (pref.includes(key)) {
      set('pref_slots', pref.filter((x) => x !== key));
      set('avoid_slots', [...avoid, key]);
    } else if (avoid.includes(key)) {
      set('avoid_slots', avoid.filter((x) => x !== key));
    } else {
      set('pref_slots', [...pref, key]);
    }
  };

  const renderForm = () => {
    if (tab === 'semesters') return (
      <>
        <div><label className={lbl}>Название</label><input className={input} value={(form.name as string) ?? ''} onChange={(e) => set('name', e.target.value)} placeholder="1 семестр 2026/2027" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Учебный год</label><input className={input} value={(form.year as string) ?? ''} onChange={(e) => set('year', e.target.value)} placeholder="2026/2027" /></div>
          <div><label className={lbl}>Номер семестра</label><input type="number" min={1} max={2} className={input} value={(form.number as number) ?? 1} onChange={(e) => set('number', +e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Начало</label><input type="date" className={input} value={(form.start_date as string) ?? ''} onChange={(e) => set('start_date', e.target.value)} /></div>
          <div><label className={lbl}>Конец</label><input type="date" className={input} value={(form.end_date as string) ?? ''} onChange={(e) => set('end_date', e.target.value)} /></div>
        </div>
        <div><label className={lbl}>Первая неделя семестра</label>
          <select className={input} value={(form.first_week as number) ?? 1} onChange={(e) => set('first_week', +e.target.value)}>
            <option value={1}>числитель (над чертой)</option>
            <option value={2}>знаменатель (под чертой)</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={(form.is_active as boolean) ?? false} onChange={(e) => set('is_active', e.target.checked)} />
          Активный семестр (для него строится и показывается расписание)
        </label>
      </>
    );
    if (tab === 'faculties') return (
      <>
        <div><label className={lbl}>Название</label><input className={input} value={(form.name as string) ?? ''} onChange={(e) => set('name', e.target.value)} /></div>
        <div><label className={lbl}>Сокращение</label><input className={input} value={(form.short_name as string) ?? ''} onChange={(e) => set('short_name', e.target.value)} /></div>
      </>
    );
    if (tab === 'groups') return (
      <>
        <div><label className={lbl}>Название группы</label><input className={input} value={(form.name as string) ?? ''} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Курс</label><input type="number" min={1} max={6} className={input} value={(form.course as number) ?? 1} onChange={(e) => set('course', +e.target.value)} /></div>
          <div><label className={lbl}>Студентов</label><input type="number" min={1} className={input} value={(form.students as number) ?? 20} onChange={(e) => set('students', +e.target.value)} /></div>
        </div>
        <div><label className={lbl}>Факультет</label>
          <select className={input} value={(form.faculty_id as string) ?? ''} onChange={(e) => set('faculty_id', e.target.value)}>
            {ds.faculties.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>
        <div><label className={lbl}>Смена группы</label>
          <select className={input} value={(form.shift as number) ?? 0} onChange={(e) => set('shift', +e.target.value)}>
            <option value={0}>любая</option>
            <option value={1}>1-я смена</option>
            <option value={2}>2-я смена</option>
          </select>
        </div>
        <div><label className={lbl}>Поток</label><input className={input} value={(form.flow as string) ?? ''} onChange={(e) => set('flow', e.target.value)} /></div>
      </>
    );
    if (tab === 'rooms') return (
      <>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Аудитория</label><input className={input} value={(form.name as string) ?? ''} onChange={(e) => set('name', e.target.value)} /></div>
          <div><label className={lbl}>Корпус</label><input className={input} value={(form.building as string) ?? ''} onChange={(e) => set('building', e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Мест</label><input type="number" min={1} className={input} value={(form.capacity as number) ?? 30} onChange={(e) => set('capacity', +e.target.value)} /></div>
          <div><label className={lbl}>Тип</label>
            <select className={input} value={(form.type as string) ?? 'Обычная'} onChange={(e) => set('type', e.target.value)}>
              {ROOM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        </div>
      </>
    );
    if (tab === 'subjects') return (
      <>
        <div><label className={lbl}>Название дисциплины</label><input className={input} value={(form.name as string) ?? ''} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Тип занятия</label>
            <select className={input} value={(form.type as string) ?? 'pr'} onChange={(e) => set('type', e.target.value)}>
              {Object.entries(TYPE_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div><label className={lbl}>Пар в неделю</label><input type="number" min={1} className={input} value={(form.per_week as number) ?? 1} onChange={(e) => set('per_week', +e.target.value)} /></div>
        </div>
        <div><label className={lbl}>Требуемый тип аудитории</label>
          <select className={input} value={(form.room_need as string) ?? ''} onChange={(e) => set('room_need', e.target.value)}>
            <option value="">Любая (обычная)</option>
            {ROOM_TYPES.filter((t) => t !== 'Обычная').map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </>
    );
    if (tab === 'teachers') return (
      <>
        <div><label className={lbl}>ФИО</label><input className={input} value={(form.name as string) ?? ''} onChange={(e) => set('name', e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Звание / степень</label><input className={input} value={(form.title as string) ?? ''} onChange={(e) => set('title', e.target.value)} /></div>
          <div><label className={lbl}>Кафедра</label><input className={input} value={(form.dept as string) ?? ''} onChange={(e) => set('dept', e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={lbl}>Часов нагрузки</label><input type="number" min={0} className={input} value={(form.hours as number) ?? 540} onChange={(e) => set('hours', +e.target.value)} /></div>
          <div><label className={lbl}>Макс. пар в день</label><input type="number" min={1} max={7} className={input} value={(form.max_per_day as number) ?? 4} onChange={(e) => set('max_per_day', +e.target.value)} /></div>
        </div>
        {(['pref_days', 'avoid_days'] as const).map((k) => (
          <div key={k}>
            <label className={lbl}>{k === 'pref_days' ? 'Желаемые дни' : 'Нежелаемые дни'}</label>
            <div className="flex gap-1 flex-wrap">
              {DAYS.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleDay(k, i)}
                  className={`rounded border px-2.5 py-1 text-xs transition-colors ${
                    ((form[k] as number[]) ?? []).includes(i)
                      ? k === 'pref_days' ? 'bg-green-600 text-white border-green-600' : 'bg-amber-500 text-white border-amber-500'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >{d}</button>
              ))}
            </div>
          </div>
        ))}
        <div>
          <label className={lbl}>Пожелания по парам: нажимайте на ячейку — зелёная (желаемо) → жёлтая (нежелательно) → пусто</label>
          <table className="border-collapse text-xs">
            <thead><tr><th></th>{DAYS.map((d) => <th key={d} className="px-1 font-medium text-slate-500">{d}</th>)}</tr></thead>
            <tbody>
              {Array.from({ length: bellCount(ds) }, (_, si) => (
                <tr key={si}>
                  <td className="pr-2 text-slate-500">{si + 1}</td>
                  {DAYS.map((__, di) => {
                    const key = `${di}:${si}`;
                    const pref = ((form.pref_slots as string[]) ?? []).includes(key);
                    const avoid = ((form.avoid_slots as string[]) ?? []).includes(key);
                    return (
                      <td key={di} className="p-0.5">
                        <button
                          type="button"
                          onClick={() => cycleSlot(di, si)}
                          aria-label={`${DAYS[di]}, ${si + 1} пара`}
                          className={`w-9 h-7 rounded border transition-colors ${pref ? 'bg-green-600 border-green-600' : avoid ? 'bg-amber-500 border-amber-500' : 'bg-white border-slate-300 hover:bg-slate-50'}`}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={(form.no_gaps as boolean) ?? false} onChange={(e) => set('no_gaps', e.target.checked)} />
          Без «окон» между парами
        </label>
      </>
    );
    // loads
    const gidList: string[] = (form.group_ids as string[]) ?? [];
    return (
      <>
        <div><label className={lbl}>Преподаватель</label>
          <select className={input} value={(form.teacher_id as string) ?? ''} onChange={(e) => set('teacher_id', e.target.value)}>
            {ds.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div><label className={lbl}>Дисциплина</label>
          <select className={input} value={(form.subject_id as string) ?? ''} onChange={(e) => set('subject_id', e.target.value)}>
            {ds.subjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({TYPE_NAMES[s.type] ?? s.type})</option>)}
          </select>
        </div>
        <div>
          <label className={lbl}>Группы</label>
          <div className="flex gap-3 flex-wrap">
            {ds.groups.map((g) => (
              <label key={g.id} className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={gidList.includes(g.id)}
                  onChange={() => set('group_ids', gidList.includes(g.id) ? gidList.filter((x) => x !== g.id) : [...gidList, g.id])}
                />
                {g.name}
              </label>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={(form.subgroups as number) === 2} onChange={(e) => set('subgroups', e.target.checked ? 2 : 0)} />
          Делить на 2 подгруппы
        </label>
        <div><label className={lbl}>Недели проведения</label>
          <select className={input} value={(form.week_pattern as number) ?? 0} onChange={(e) => set('week_pattern', +e.target.value)}>
            {Object.entries(WEEK_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </>
    );
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-5 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-semibold text-slate-800">{isNew ? 'Новая запись' : 'Изменить запись'}</h3>
        {renderForm()}
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50 transition-colors">Отмена</button>
          <button
            disabled={busy}
            onClick={() => onSave(form)}
            className="rounded-md bg-blue-900 hover:bg-blue-800 text-white px-4 py-2 text-sm font-medium disabled:opacity-60 transition-colors"
          >Сохранить</button>
        </div>
      </div>
    </div>
  );
}
