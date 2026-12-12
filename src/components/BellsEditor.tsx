import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Bell, Dataset, Lesson } from '@/lib/types';
import { DEFAULT_BELLS, MAX_PAIRS, bellCount, bellLabel, bellOf, validateBells } from '@/lib/bells';
import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react';

type Row = Omit<Bell, 'id'>;

const pad = (n: number) => String(n).padStart(2, '0');
const addMin = (t: string, m: number) => {
  const [h, mm] = t.split(':').map(Number);
  const v = Math.min(23 * 60 + 59, h * 60 + mm + m);
  return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`;
};

export default function BellsEditor({ ds, lessons, refresh }: { ds: Dataset; lessons: Lesson[]; refresh: () => Promise<void> }) {
  const init = (): Row[] => Array.from({ length: bellCount(ds) }, (_, i) => ({ ...(bellOf(ds, i) as Row) }));
  const [rows, setRows] = useState<Row[]>(init);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  useEffect(() => { setRows(init()); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ds.bells]);

  const upd = (slot: number, k: keyof Row, v: string | number) => {
    setOk(false);
    setRows((r) => r.map((x) => (x.slot === slot ? { ...x, [k]: v } : x)));
  };

  const addPair = () => {
    if (rows.length >= MAX_PAIRS) return;
    setOk(false);
    const last = rows[rows.length - 1];
    const s = last ? addMin(last.h2_end, 10) : '08:00';
    setRows([...rows, { slot: rows.length, h1_start: s, h1_end: addMin(s, 45), h2_start: addMin(s, 50), h2_end: addMin(s, 95), shift: last?.shift ?? 1 }]);
  };

  const removeLast = () => {
    if (rows.length <= 1) return;
    setOk(false);
    setRows(rows.slice(0, -1));
  };

  const save = async () => {
    const e = validateBells(rows);
    if (e) { setErr(e); return; }
    const orphan = lessons.filter((l) => l.slot >= rows.length).length;
    if (orphan) {
      setErr(`На удаляемые пары (№ ${rows.length + 1} и далее) уже поставлено занятий: ${orphan}. Перенесите их на вкладке «Расписание» или сформируйте расписание заново.`);
      return;
    }
    setErr(null);
    setBusy(true);
    const up = await supabase.from('bells').upsert(rows, { onConflict: 'slot' });
    const del = up.error ? null : await supabase.from('bells').delete().gte('slot', rows.length);
    setBusy(false);
    const error = up.error ?? del?.error;
    if (error) { setErr('Не удалось сохранить: ' + error.message); return; }
    setOk(true);
    await refresh();
  };

  const reset = () => { setOk(false); setErr(null); setRows(DEFAULT_BELLS.map((b) => ({ ...b }))); };

  const inp = 'border border-slate-300 rounded-md px-2 py-1.5 text-sm bg-white';
  const th = 'border border-slate-200 bg-slate-50 p-2 text-left font-semibold';
  const td = 'border border-slate-200 p-2';
  return (
    <div className="p-4">
      <p className="text-sm text-slate-500 mb-3">
        Задайте число пар и время звонков (до {MAX_PAIRS} пар). Для двух смен добавьте пары второй смены и отметьте у них «2-я смена»; затем у групп выберите смену на вкладке «Группы». Группа с выбранной сменой ставится только в пары своей смены.
      </p>
      <div className="overflow-x-auto">
        <table className="border-collapse text-sm w-full">
          <thead>
            <tr><th className={th}>Пара</th><th className={th}>Смена</th><th className={th}>1-я часть: начало</th><th className={th}>конец</th><th className={th}>2-я часть: начало</th><th className={th}>конец</th><th className={th}>Итого</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.slot}>
                <td className={td + ' font-medium'}>{r.slot + 1}</td>
                <td className={td}>
                  <select className={inp} value={r.shift} onChange={(e) => upd(r.slot, 'shift', +e.target.value)} aria-label={`Пара ${r.slot + 1}, смена`}>
                    <option value={1}>1-я</option>
                    <option value={2}>2-я</option>
                  </select>
                </td>
                {(['h1_start', 'h1_end', 'h2_start', 'h2_end'] as const).map((k) => (
                  <td key={k} className={td}>
                    <input type="time" className={inp} value={r[k]} onChange={(e) => upd(r.slot, k, e.target.value)} aria-label={`Пара ${r.slot + 1}, ${k}`} />
                  </td>
                ))}
                <td className={td + ' text-slate-500 whitespace-nowrap'}>{bellLabel({ bells: [{ id: '', ...r }] }, r.slot)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {err && <p className="text-sm text-red-600 mt-3">{err}</p>}
      {ok && <p className="text-sm text-green-700 mt-3">Звонки сохранены.</p>}
      <div className="flex gap-2 mt-4 flex-wrap">
        <button onClick={addPair} disabled={rows.length >= MAX_PAIRS} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-sm disabled:opacity-40">
          <Plus size={15} /> Добавить пару
        </button>
        <button onClick={removeLast} disabled={rows.length <= 1} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-sm disabled:opacity-40">
          <Trash2 size={15} /> Убрать последнюю
        </button>
        <button onClick={save} disabled={busy} className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 hover:bg-blue-800 text-white px-4 py-2 text-sm font-medium disabled:opacity-60">
          <Save size={15} /> {busy ? 'Сохранение…' : 'Сохранить'}
        </button>
        <button onClick={reset} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-sm">
          <RotateCcw size={15} /> Стандартная сетка
        </button>
      </div>
    </div>
  );
}
