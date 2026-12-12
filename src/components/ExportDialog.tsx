import { useEffect, useMemo, useState } from 'react';
import type { Dataset, Lesson, Semester } from '@/lib/types';
import { fmtPeriod } from '@/lib/semester';
import { buildPage, DEFAULT_META, downloadXlsx, openPrint, type ExportMeta } from '@/lib/officialExport';
import { FileSpreadsheet, Printer, X } from 'lucide-react';

interface Props { ds: Dataset; lessons: Lesson[]; semester?: Semester | null; initialGroupId?: string; onClose: () => void }

const KEY = 'export-meta-v1';
const FIELDS: [keyof ExportMeta, string][] = [
  ['approverPost', 'Должность утверждающего'], ['approverName', 'Инициалы и фамилия (Первый проректор)'],
  ['year', 'Учебный год (например 2026/2027)'], ['semester', 'Семестр'],
  ['form', 'Форма получения образования'], ['period', 'Период (например: с 07.09.2026 по 07.11.2026)'],
  ['dean', 'Декан факультета (инициалы, фамилия)'], ['methodist', 'Методист учебно-методического отдела'],
];

export default function ExportDialog({ ds, lessons, semester, initialGroupId, onClose }: Props) {
  const combos = useMemo(() => {
    const m = new Map<string, { faculty_id: string; course: number }>();
    ds.groups.forEach((g) => m.set(`${g.faculty_id}|${g.course}`, { faculty_id: g.faculty_id, course: g.course }));
    return [...m.entries()]
      .map(([k, v]) => ({ k, ...v, label: `${ds.faculties.find((f) => f.id === v.faculty_id)?.short_name ?? '?'} · курс ${v.course}` }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ru'));
  }, [ds]);
  const g0 = ds.groups.find((g) => g.id === initialGroupId);
  const [sel, setSel] = useState<string>(g0 ? `${g0.faculty_id}|${g0.course}` : 'all');
  const [meta, setMeta] = useState<ExportMeta>(DEFAULT_META);

  useEffect(() => {
    let saved: Partial<ExportMeta> = {};
    try { const raw = localStorage.getItem(KEY); if (raw) saved = JSON.parse(raw); } catch { /* нет доступа к хранилищу */ }
    // Год, номер семестра и период берём из активного семестра
    const fromSem: Partial<ExportMeta> = semester
      ? { year: semester.year || DEFAULT_META.year, semester: String(semester.number), period: fmtPeriod(semester) }
      : {};
    setMeta({ ...DEFAULT_META, ...saved, ...fromSem });
  }, [semester]);
  const upd = (k: keyof ExportMeta, v: string) => {
    const n = { ...meta, [k]: v };
    setMeta(n);
    try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* ignore */ }
  };
  const pages = () =>
    combos.filter((c) => sel === 'all' || c.k === sel).map((c) => buildPage(ds, lessons, c.faculty_id, c.course)).filter((p) => p.days.length);
  const run = (fn: (p: ReturnType<typeof pages>) => void) => {
    const p = pages();
    if (!p.length) { alert('Нет занятий для выбранного курса. Сначала сгенерируйте расписание.'); return; }
    fn(p);
  };
  const inp = 'w-full rounded border border-slate-300 px-2 py-1.5 text-sm';
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 print:hidden">
      <div className="bg-white rounded-lg w-full max-w-xl max-h-[90vh] overflow-auto p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-slate-900">Экспорт расписания по форме вуза</h3>
          <button onClick={onClose} aria-label="Закрыть"><X size={18} /></button>
        </div>
        <label className="text-xs text-slate-500">Факультет и курс</label>
        <select className={inp + ' mb-3'} value={sel} onChange={(e) => setSel(e.target.value)}>
          <option value="all">Все курсы (каждый на отдельной странице)</option>
          {combos.map((c) => <option key={c.k} value={c.k}>{c.label}</option>)}
        </select>
        <div className="grid sm:grid-cols-2 gap-3">
          {FIELDS.map(([k, t]) => (
            <div key={k} className={k === 'form' || k === 'period' ? 'sm:col-span-2' : ''}>
              <label className="text-xs text-slate-500">{t}</label>
              <input className={inp} value={meta[k]} onChange={(e) => upd(k, e.target.value)} />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <button className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 text-white px-4 py-2 text-sm" onClick={() => run((p) => openPrint(p, meta))}>
            <Printer size={15} /> PDF / печать
          </button>
          <button className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 text-sm" onClick={() => run((p) => downloadXlsx(p, meta))}>
            <FileSpreadsheet size={15} /> Excel (.xlsx)
          </button>
        </div>
        <p className="text-xs text-slate-500 mt-3">В окне печати выберите «Сохранить как PDF», формат A4, книжная ориентация.</p>
      </div>
    </div>
  );
}
