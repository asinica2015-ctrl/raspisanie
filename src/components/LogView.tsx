import type { LogEntry } from '@/lib/scheduler';
import { AlertTriangle, AlertOctagon, Inbox } from 'lucide-react';

export default function LogView({ logs }: { logs: LogEntry[] }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-semibold text-slate-800 mb-3">Журнал конфликтов и пожеланий</h2>
      {logs.length === 0 ? (
        <p className="flex items-center gap-2 text-slate-500">
          <Inbox size={16} /> Записей нет. Нажмите «Сгенерировать расписание» на дашборде.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {logs.map((l, i) => (
            <li
              key={i}
              className={`flex items-start gap-2 text-sm ${l.kind === 'error' ? 'text-red-600' : 'text-amber-600'}`}
            >
              {l.kind === 'error' ? (
                <AlertOctagon size={15} className="shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              )}
              {l.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
