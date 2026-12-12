import type { Dataset, Lesson } from './types';
import { DAYS } from './constants';
import { bellHalves } from './bells';

export interface ExportMeta {
  approverPost: string;
  approverName: string;
  year: string;
  semester: string;
  form: string;
  period: string;
  dean: string;
  methodist: string;
}

export const DEFAULT_META: ExportMeta = {
  approverPost: 'Первый проректор',
  approverName: '',
  year: '2026/2027',
  semester: '1',
  form: 'очная (дневная) форма получения образования',
  period: '',
  dean: '',
  methodist: '',
};

const TYPE_ABBR: Record<string, string> = { lec: 'ЛК', pr: 'ПЗ', sem: 'СЗ', lab: 'ЛР' };

function shortTitle(title: string): string {
  const t = (title.split(',').pop() ?? '').trim().toLowerCase();
  if (t.startsWith('ст.') || t.startsWith('старш')) return 'Ст. преп.';
  if (t.startsWith('доцент')) return 'Доц.';
  if (t.startsWith('профессор')) return 'Проф.';
  if (t.startsWith('ассистент')) return 'Ассист.';
  if (t.startsWith('преподаватель')) return 'Преп.';
  return '';
}

/** «1-101», «Корпус 1» → «101/1» (аудитория/корпус, как в образце) */
function roomLabel(name: string, building: string): string {
  const num = name.includes('-') ? name.split('-').slice(1).join('-') : name;
  const b = (building.match(/\d+/) ?? [''])[0];
  return b ? `${num}/${b}` : num;
}

export interface Entry { subgroup: number; room: string; week: number; from: string }
export interface Block {
  key: string;
  title: string;      // «ЛК Название»
  teacher: string;    // «Ст. преп. Иванов А.А.»
  entries: Entry[];
}
export interface Cell { span: number; blocks: Block[] }
export interface SlotRow { slot: number; halves: [string, string]; cells: Cell[] }
export interface DayBlock { day: number; rows: SlotRow[] }
export interface Page {
  title: string;
  faculty: string;
  course: number;
  groups: { name: string; students: number; faculty: string }[];
  days: DayBlock[];
}

export function buildPage(ds: Dataset, lessons: Lesson[], facultyId: string, course: number): Page {
  const faculty = ds.faculties.find((f) => f.id === facultyId);
  const groups = ds.groups
    .filter((g) => g.faculty_id === facultyId && g.course === course)
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const idx = new Map(groups.map((g, i) => [g.id, i]));

  const days: DayBlock[] = [];
  for (let d = 0; d < DAYS.length; d++) {
    const slots = new Set<number>();
    const perSlot = new Map<number, Map<string, Block & { cols: Set<number> }>>();
    for (const l of lessons) {
      if (l.day !== d) continue;
      const ld = ds.loads.find((x) => x.id === l.load_id);
      if (!ld) continue;
      const cols = ld.group_ids.map((g) => idx.get(g)).filter((x): x is number => x !== undefined);
      if (!cols.length) continue;
      const sj = ds.subjects.find((s) => s.id === ld.subject_id);
      const t = ds.teachers.find((x) => x.id === ld.teacher_id);
      const room = ds.rooms.find((r) => r.id === l.room_id);
      slots.add(l.slot);
      const m = perSlot.get(l.slot) ?? new Map();
      perSlot.set(l.slot, m);
      let b = m.get(ld.id);
      if (!b) {
        const tt = t ? [shortTitle(t.title), t.name].filter(Boolean).join(' ') : '';
        b = {
          key: ld.id,
          title: `${TYPE_ABBR[sj?.type ?? ''] ?? ''} ${sj?.name ?? ''}`.trim(),
          teacher: tt,
          entries: [],
          cols: new Set(cols),
        };
        m.set(ld.id, b);
      }
      b.entries.push({ subgroup: l.subgroup, room: room ? roomLabel(room.name, room.building) : '', week: l.week, from: l.starts_from ? l.starts_from.split('-').reverse().slice(0, 2).join('.') : '' });
    }
    const rows: SlotRow[] = [...slots].sort((a, b) => a - b).map((slot) => {
      const blocks = [...perSlot.get(slot)!.values()];
      const perCol: Block[][] = groups.map((_, c) => blocks.filter((b) => b.cols.has(c)));
      const cells: Cell[] = [];
      for (let c = 0; c < groups.length; c++) {
        const k = perCol[c].map((b) => b.key).sort().join('|');
        const last = cells[cells.length - 1];
        const lastKey = last ? last.blocks.map((b) => b.key).sort().join('|') : null;
        if (last && k === lastKey) last.span++;
        else cells.push({ span: 1, blocks: perCol[c] });
      }
      return { slot, halves: bellHalves(ds, slot), cells };
    });
    if (rows.length) days.push({ day: d, rows });
  }
  return {
    title: `${faculty?.name ?? ''}, курс ${course}`,
    faculty: faculty?.name ?? '',
    course,
    groups: groups.map((g) => ({ name: g.name, students: g.students, faculty: faculty?.short_name ?? '' })),
    days,
  };
}

const DAY_FULL = ['ПОНЕДЕЛЬНИК', 'ВТОРНИК', 'СРЕДА', 'ЧЕТВЕРГ', 'ПЯТНИЦА', 'СУББОТА'];
const WEEK_TXT: Record<number, string> = { 1: 'над чертой', 2: 'под чертой' };

function entryText(b: Block): string {
  const subs = b.entries.length > 1 || b.entries[0]?.subgroup;
  const parts = b.entries
    .slice()
    .sort((a, c) => a.subgroup - c.subgroup)
    .map((e) => {
      const r = e.room ? `ауд.${e.room}` : '';
      const w = e.week ? ` (${WEEK_TXT[e.week]})` : '';
      return subs && e.subgroup ? `${e.subgroup} п/г ${r}${w}` : `${r}${w}`;
    });
  const from = b.entries.find((e) => e.from)?.from;
  return `${from ? `С ${from}. ` : ''}${b.teacher} ${parts.join('; ')}`.trim();
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

function headerLines(p: Page, m: ExportMeta): string[] {
  const l = [
    'РАСПИСАНИЕ УЧЕБНЫХ ЗАНЯТИЙ',
    /^факультет\s/i.test(p.faculty)
      ? `для студентов факультета ${p.faculty.replace(/^факультет\s+/i, '')}`
      : `для студентов: ${p.faculty}`,
    `на ${m.semester} семестр ${m.year} уч. год`,
    `курс ${p.course}`,
    `(${m.form})`,
  ];
  if (m.period.trim()) l.push(m.period.trim());
  return l;
}

export function renderHtml(pages: Page[], m: ExportMeta): string {
  const body = pages.map((p, i) => {
    const th = p.groups
      .map((g) => `<th>Группа ${esc(g.name)}<br>(${g.students} чел.)</th>`)
      .join('');
    const th2 = p.groups.map((g) => `<th class="sub">${esc(g.faculty)}</th>`).join('');
    const rows = p.days
      .map((d) =>
        d.rows
          .map((r, ri) => {
            const cells = r.cells
              .map((c) => {
                if (!c.blocks.length) return `<td colspan="${c.span}"></td>`;
                const inner = c.blocks
                  .map((b) => `<div class="blk"><b>${esc(b.title)}</b><br>${esc(entryText(b))}</div>`)
                  .join('');
                return `<td colspan="${c.span}">${inner}</td>`;
              })
              .join('');
            const day = ri === 0 ? `<td class="day" rowspan="${d.rows.length}"><span>${DAY_FULL[d.day]}</span></td>` : '';
            return `<tr class="${ri === 0 ? 'first' : ''}">${day}<td class="time"><b>${r.halves[0]}<br>${r.halves[1]}</b></td>${cells}</tr>`;
          })
          .join('')
      )
      .join('');
    return `<section class="${i ? 'brk' : ''}">
<div class="appr"><b>УТВЕРЖДАЮ</b><br>${esc(m.approverPost)}<br><span class="r">${esc(m.approverName) || '&nbsp;'}</span><br>«____»_______________ ${esc(m.year.split('/')[0])} г.</div>
<div class="ttl">${headerLines(p, m).map((x, k) => (k === 0 ? `<div class="big">${esc(x)}</div>` : `<div>${esc(x)}</div>`)).join('')}</div>
<table><thead>
<tr><th rowspan="2" class="d"><span>День недели</span></th><th rowspan="2" class="t">Время проведения занятий</th>${th}</tr>
<tr>${th2}</tr></thead><tbody>${rows}</tbody></table>
<div class="sign"><div>Декан факультета ${esc(m.dean) || '____________'}</div><div>Методист учебно-методического отдела ${esc(m.methodist) || '____________'}</div></div>
</section>`;
  }).join('');
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Расписание учебных занятий</title><style>
@page{size:A4 portrait;margin:12mm 10mm}
*{box-sizing:border-box}body{margin:0;font-family:"Times New Roman",Times,serif;font-size:9.5pt;color:#000}
section.brk{page-break-before:always}
.appr{margin-left:62%;line-height:1.3;margin-bottom:10mm}.appr .r{display:block;text-align:right}
.ttl{text-align:center;line-height:1.35;margin-bottom:6mm}.ttl .big{font-size:11pt}
table{border-collapse:collapse;width:100%;table-layout:fixed}
th,td{border:1.2px solid #000;padding:2px 3px;text-align:center;vertical-align:middle}
th{font-weight:bold}th.sub{font-weight:normal;font-size:8pt}
th.d,td.day{width:6mm;padding:0}th.t,td.time{width:22mm;font-size:8pt}
.d span,.day span{display:block;writing-mode:vertical-rl;transform:rotate(180deg);white-space:nowrap;font-weight:bold;margin:auto}
.day span{font-size:8.5pt}.d span{font-size:7.5pt}
tr.first td{border-top:2px solid #000}tr.hide{display:none}
.blk+.blk{border-top:1px solid #000;margin-top:2px;padding-top:2px}
tr{page-break-inside:avoid}
.sign{margin-top:8mm;display:flex;justify-content:space-between;font-weight:bold;font-size:10pt}
@media screen{body{padding:10mm;background:#eee}section{background:#fff;max-width:210mm;margin:0 auto 10mm;padding:12mm 10mm}}
</style></head><body>${body}</body></html>`;
}

export function openPrint(pages: Page[], m: ExportMeta) {
  const w = window.open('', '_blank');
  if (!w) { alert('Браузер заблокировал окно. Разрешите всплывающие окна для сайта.'); return; }
  w.document.open();
  w.document.write(renderHtml(pages, m));
  w.document.close();
  w.onload = () => w.print();
  setTimeout(() => { try { w.print(); } catch { /* окно закрыто */ } }, 600);
}

// ───────────── Excel (.xlsx) без сторонних библиотек ─────────────

interface Run { t: string; b?: boolean }
interface XCell { runs: Run[]; s: number }

const XS = { DEF: 0, CELL: 1, HDR: 2, ROT: 3, SMALLB: 4, SMALL: 5, LEFTB: 6, TITLEBIG: 7, TITLE: 8, RIGHT: 9, LEFT: 10 };
const FONTS = [
  { sz: 10 }, { sz: 10, b: 1 }, { sz: 11 }, { sz: 11, b: 1 }, { sz: 12, b: 1 }, { sz: 9 }, { sz: 9, b: 1 },
];
// font, border, horizontal, rotation
const XFS: [number, number, string, number][] = [
  [0, 0, 'left', 0], [0, 1, 'center', 0], [3, 1, 'center', 0], [1, 1, 'center', 90], [6, 1, 'center', 0],
  [5, 1, 'center', 0], [3, 0, 'left', 0], [4, 0, 'center', 0], [2, 0, 'center', 0], [2, 0, 'right', 0], [2, 0, 'left', 0],
];

const colL = (c: number) => { let s = ''; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
const addr = (r: number, c: number) => colL(c) + r;
const xe = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

class Sheet {
  cells = new Map<number, Map<number, XCell>>();
  merges: string[] = [];
  cols: number[] = [];
  heights = new Map<number, number>();
  put(r: number, c: number, runs: Run[] | string, s: number) {
    const row = this.cells.get(r) ?? new Map<number, XCell>();
    this.cells.set(r, row);
    row.set(c, { runs: typeof runs === 'string' ? (runs ? [{ t: runs }] : []) : runs, s });
  }
  block(r1: number, c1: number, r2: number, c2: number, runs: Run[] | string, s: number) {
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) this.put(r, c, r === r1 && c === c1 ? runs : '', s);
    if (r2 > r1 || c2 > c1) this.merges.push(`${addr(r1, c1)}:${addr(r2, c2)}`);
  }
  xml(): string {
    const rows = [...this.cells.keys()].sort((a, b) => a - b).map((r) => {
      const cs = [...this.cells.get(r)!.entries()].sort((a, b) => a[0] - b[0]).map(([c, x]) => {
        const a = addr(r, c);
        if (!x.runs.length) return `<c r="${a}" s="${x.s}"/>`;
        const f = FONTS[XFS[x.s][0]];
        const rich = x.runs.map((u) => `<r><rPr>${u.b || f.b ? '<b/>' : ''}<sz val="${f.sz}"/><rFont val="Times New Roman"/></rPr><t xml:space="preserve">${xe(u.t)}</t></r>`).join('');
        return `<c r="${a}" s="${x.s}" t="inlineStr"><is>${rich}</is></c>`;
      }).join('');
      const h = this.heights.get(r);
      return `<row r="${r}"${h ? ` ht="${h}" customHeight="1"` : ''}>${cs}</row>`;
    }).join('');
    const cols = this.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const mg = this.merges.length ? `<mergeCells count="${this.merges.length}">${this.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${rows}</sheetData>${mg}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }
}

function buildSheet(p: Page, m: ExportMeta): Sheet {
  const sh = new Sheet();
  const n = p.groups.length, last = 2 + n;
  sh.cols = [7, 14, ...Array(n).fill(Math.max(24, Math.floor(96 / Math.max(1, n))))];
  let r = 1;
  const line = (text: string, s: number, from = 1) => {
    sh.block(r, from, r, last, text, s);
    r++;
  };
  const from = Math.max(3, last - 1);
  line('УТВЕРЖДАЮ', XS.LEFTB, from);
  line(m.approverPost, XS.LEFT, from);
  line(m.approverName || ' ', XS.RIGHT, from);
  line(`«____»_______________ ${m.year.split('/')[0]} г.`, XS.LEFT, from);
  r++;
  headerLines(p, m).forEach((x, k) => line(x, k === 0 ? XS.TITLEBIG : XS.TITLE));
  r++;
  const h1 = r;
  sh.block(h1, 1, h1 + 1, 1, 'День недели', XS.ROT);
  sh.block(h1, 2, h1 + 1, 2, 'Время проведения занятий', XS.SMALLB);
  p.groups.forEach((g, i) => {
    sh.put(h1, 3 + i, `Группа ${g.name}\n(${g.students} чел.)`, XS.HDR);
    sh.put(h1 + 1, 3 + i, g.faculty, XS.SMALL);
  });
  sh.heights.set(h1, 32);
  r = h1 + 2;
  for (const d of p.days) {
    const start = r;
    for (const sr of d.rows) {
      sh.put(r, 2, `${sr.halves[0]}\n${sr.halves[1]}`, XS.SMALLB);
      let col = 3, lines3 = 3;
      for (const c of sr.cells) {
        const runs: Run[] = [];
        c.blocks.forEach((b, bi) => {
          if (bi) runs.push({ t: '\n———\n' });
          runs.push({ t: b.title + '\n', b: true });
          runs.push({ t: entryText(b) });
        });
        sh.block(r, col, r, col + c.span - 1, runs, XS.CELL);
        const width = sh.cols[col - 1] * c.span;
        const text = runs.map((u) => u.t).join('');
        const lines = text.split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / (width * 0.95))), 0);
        lines3 = Math.max(lines3, lines);
        col += c.span;
      }
      sh.heights.set(r, Math.max(40, lines3 * 13.5));
      r++;
    }
    // вертикальное название дня должно помещаться в одну строку
    const total = d.rows.reduce((a, _, i) => a + (sh.heights.get(start + i) ?? 40), 0);
    const need = DAY_FULL[d.day].length * 9.5;
    if (total < need) d.rows.forEach((_, i) => sh.heights.set(start + i, (sh.heights.get(start + i) ?? 40) + (need - total) / d.rows.length));
    sh.block(start, 1, r - 1, 1, DAY_FULL[d.day], XS.ROT);
  }
  r++;
  line(`Декан факультета ${m.dean || '____________'}`, XS.LEFTB);
  line(`Методист учебно-методического отдела ${m.methodist || '____________'}`, XS.LEFTB);
  return sh;
}

const stylesXml = () =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="${FONTS.length}">${FONTS.map((f) => `<font>${f.b ? '<b/>' : ''}<sz val="${f.sz}"/><name val="Times New Roman"/></font>`).join('')}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${XFS.length}">${XFS.map(([f, b, h, rot]) => `<xf numFmtId="0" fontId="${f}" fillId="0" borderId="${b}" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="center" wrapText="1"${rot ? ` textRotation="${rot}"` : ''}/></xf>`).join('')}</cellXfs></styleSheet>`;

// Минимальный ZIP без сжатия (метод STORE)
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(files: [string, string][]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => [v & 255, (v >> 8) & 255];
  const u32 = (v: number) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  for (const [name, text] of files) {
    const nm = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const common = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(33), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nm.length), ...u16(0)];
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4, ...common]), nm, data);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), nm);
    offset += 30 + nm.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), 0, 0]);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let o = 0;
  for (const b of all) { out.set(b, o); o += b.length; }
  return out;
}

export function buildXlsx(pages: Page[], m: ExportMeta): Uint8Array {
  const used = new Set<string>();
  const names = pages.map((p, i) => {
    let base = (p.groups[0]?.name ? `${p.groups[0].name} · курс ${p.course}` : `Курс ${p.course}`).replace(/[\[\]:*?/\\]/g, ' ').slice(0, 28);
    let nm = base, k = 2;
    while (used.has(nm.toLowerCase())) nm = `${base.slice(0, 26)} ${k++}`;
    used.add(nm.toLowerCase());
    return nm || `Лист ${i + 1}`;
  });
  const files: [string, string][] = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${pages.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xe(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${pages.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${pages.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', stylesXml()],
    ...pages.map((p, i) => [`xl/worksheets/sheet${i + 1}.xml`, buildSheet(p, m).xml()] as [string, string]),
  ];
  return zip(files);
}

export function downloadXlsx(pages: Page[], m: ExportMeta) {
  const bytes = buildXlsx(pages, m);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'raspisanie.xlsx';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
