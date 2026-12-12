import type { Dataset, Lesson, Load, Room, Subject, Teacher, Group, Semester } from './types';
import { DAYS } from './constants';
import { semesterWeeks } from './semester';
import { bellCount, bellShift } from './bells';

export interface LogEntry {
  kind: 'error' | 'warning';
  message: string;
}

export type Mode = 'group' | 'teacher' | 'room';

export interface GenOptions {
  /** Сохранить закреплённые пары и разместить остальные вокруг них */
  keepPinned?: boolean;
  /** Бюджет времени на улучшение расписания, мс */
  timeMs?: number;
}

const TYPE = { lec: 'Лекция', pr: 'Практ.', lab: 'Лаб.', sem: 'Семинар' } as Record<string, string>;
const weekOverlap = (a: number, b: number) => !a || !b || a === b;

export class Scheduler {
  ds: Dataset;
  lessons: Lesson[] = [];
  log: LogEntry[] = [];
  semester: Semester | null;
  weeks: number;
  slotCount: number;
  private loads = new Map<string, Load>();
  private subjects = new Map<string, Subject>();
  private teachers = new Map<string, Teacher>();
  private rooms = new Map<string, Room>();
  private groups = new Map<string, Group>();

  constructor(ds: Dataset, semester: Semester | null = null) {
    this.ds = ds;
    this.semester = semester;
    this.weeks = semesterWeeks(semester);
    this.slotCount = bellCount(ds);
    ds.loads.forEach((x) => this.loads.set(x.id, x));
    ds.subjects.forEach((x) => this.subjects.set(x.id, x));
    ds.teachers.forEach((x) => this.teachers.set(x.id, x));
    ds.rooms.forEach((x) => this.rooms.set(x.id, x));
    ds.groups.forEach((x) => this.groups.set(x.id, x));
  }

  load(id: string) { return this.loads.get(id); }
  subject(id: string) { return this.subjects.get(id); }
  teacher(id: string) { return this.teachers.get(id); }
  room(id: string | null) { return id ? this.rooms.get(id) : undefined; }
  group(id: string) { return this.groups.get(id); }
  loadGroups(l: Load): string[] { return l.group_ids ?? []; }
  loadSubject(l: Load) { return this.subject(l.subject_id); }
  loadTeacher(l: Load) { return this.teacher(l.teacher_id); }

  loadStudents(l: Load, sub: number): number {
    const total = this.loadGroups(l).reduce((a, gid) => a + (this.group(gid)?.students ?? 0), 0);
    return sub ? Math.ceil(total / 2) : total;
  }

  lessonName(lesson: Lesson): string {
    const ld = this.load(lesson.load_id);
    const s = ld ? this.loadSubject(ld) : undefined;
    if (!ld || !s) return '—';
    return `${s.name} (${TYPE[s.type] ?? s.type})`;
  }

  shiftOf(slot: number): number { return bellShift(this.ds, slot); }

  /** Номер пары внутри своей смены (с 0). */
  shiftIndex(slot: number): number {
    const sh = this.shiftOf(slot);
    let n = 0;
    for (let i = 0; i < slot; i++) if (this.shiftOf(i) === sh) n++;
    return n;
  }

  /** Группа может учиться в эту пару, только если пара относится к её смене. */
  groupsAllowSlot(groupIds: string[], slot: number): boolean {
    const sh = this.shiftOf(slot);
    return groupIds.every((g) => {
      const x = this.group(g)?.shift ?? 0;
      return x === 0 || x === sh;
    });
  }

  static hasGap(slots: number[]): boolean {
    if (slots.length < 2) return false;
    const u = [...new Set(slots)].sort((a, b) => a - b);
    return u[u.length - 1] - u[0] + 1 > u.length;
  }

  /**
   * «Окно» у группы: между первой и последней парой дня есть пустая пара.
   * Числитель и знаменатель проверяются отдельно (пары «каждую неделю» входят в обе).
   */
  groupHasGap(gid: string, day: number, lessons: Lesson[] = this.lessons): boolean {
    const mine = lessons.filter((l) => l.day === day && this.load(l.load_id)?.group_ids.includes(gid));
    return [1, 2].some((w) => Scheduler.hasGap(mine.filter((l) => !l.week || l.week === w).map((l) => l.slot)));
  }

  /** Жёсткие конфликты при постановке пары в (day, slot, room). Используется при ручном переносе. */
  conflicts(lesson: Lesson, day: number, slot: number, roomId: string | null, checkGaps = true): string[] {
    const out: string[] = [];
    const ld = this.load(lesson.load_id);
    if (!ld) return ['Занятие без нагрузки'];
    for (const o of this.lessons) {
      if (o.id === lesson.id || o.day !== day || o.slot !== slot) continue;
      if (!weekOverlap(o.week, lesson.week)) continue;
      const od = this.load(o.load_id);
      if (!od) continue;
      if (od.teacher_id === ld.teacher_id) out.push('Преподаватель занят');
      const overlap =
        this.loadGroups(od).some((g) => this.loadGroups(ld).includes(g)) &&
        !(o.subgroup && lesson.subgroup && o.subgroup !== lesson.subgroup);
      if (overlap) out.push('Группа занята');
      if (roomId && o.room_id === roomId) out.push('Аудитория занята');
    }
    if (roomId) {
      const r = this.room(roomId);
      const sj = this.loadSubject(ld);
      if (r) {
        if (r.capacity < this.loadStudents(ld, lesson.subgroup)) out.push('Мала вместимость');
        if (sj?.room_need && r.type !== sj.room_need) out.push('Тип аудитории');
      }
    }
    if (!this.groupsAllowSlot(ld.group_ids, slot)) {
      const wrong = ld.group_ids.filter((g) => !this.groupsAllowSlot([g], slot)).map((g) => this.group(g)?.name ?? '');
      out.push(`Не их смена: ${wrong.join(', ')}`);
    }
    if (checkGaps) {
      const moved = { ...lesson, day, slot };
      const sim = this.lessons.some((o) => o.id === lesson.id)
        ? this.lessons.map((o) => (o.id === lesson.id ? moved : o))
        : [...this.lessons, moved];
      const days = new Set([day]);
      if (lesson.day >= 0) days.add(lesson.day);
      for (const g of ld.group_ids) {
        for (const d of days) {
          if (this.groupHasGap(g, d, sim)) {
            out.push(`Окно у группы ${this.group(g)?.name ?? ''}`.trim());
            break;
          }
        }
      }
    }
    return [...new Set(out)];
  }

  // ───────────────────────────── генерация ─────────────────────────────

  generate(opts: GenOptions = {}): void {
    const t0 = Date.now();
    const budget = opts.timeMs ?? 1500;
    const kept = opts.keepPinned
      ? this.lessons.filter((l) => l.pinned && l.day >= 0 && this.loads.has(l.load_id))
      : [];
    this.lessons = [];
    this.log = [];

    // Индексы занятости по ключу «сущность|день»
    const T = new Map<string, Lesson[]>();
    const G = new Map<string, Lesson[]>();
    const R = new Map<string, Lesson[]>();
    const D = new Map<string, Lesson[]>();
    const push = (m: Map<string, Lesson[]>, k: string, l: Lesson) => {
      const a = m.get(k);
      if (a) a.push(l); else m.set(k, [l]);
    };
    const pull = (m: Map<string, Lesson[]>, k: string, l: Lesson) => {
      const a = m.get(k);
      const i = a ? a.indexOf(l) : -1;
      if (a && i >= 0) a.splice(i, 1);
    };
    const keysOf = (l: Lesson) => {
      const ld = this.loads.get(l.load_id)!;
      return {
        t: `${ld.teacher_id}|${l.day}`,
        g: ld.group_ids.map((g) => `${g}|${l.day}`),
        r: l.room_id ? `${l.room_id}|${l.day}` : null,
        d: `${ld.id}|${l.subgroup}|${l.day}`,
      };
    };
    const idxAdd = (l: Lesson) => {
      const k = keysOf(l);
      push(T, k.t, l);
      k.g.forEach((x) => push(G, x, l));
      if (k.r) push(R, k.r, l);
      push(D, k.d, l);
    };
    const idxDel = (l: Lesson) => {
      const k = keysOf(l);
      pull(T, k.t, l);
      k.g.forEach((x) => pull(G, x, l));
      if (k.r) pull(R, k.r, l);
      pull(D, k.d, l);
    };

    // Подходящие аудитории (кэш)
    const roomCache = new Map<string, Room[]>();
    const roomsFor = (l: Lesson): Room[] => {
      const key = `${l.load_id}|${l.subgroup}`;
      let r = roomCache.get(key);
      if (!r) {
        const ld = this.loads.get(l.load_id)!;
        const sj = this.loadSubject(ld);
        const n = this.loadStudents(ld, l.subgroup);
        r = this.ds.rooms
          .filter((x) => x.capacity >= n && (!sj?.room_need || x.type === sj.room_need))
          .sort((a, b) => a.capacity - b.capacity);
        roomCache.set(key, r);
      }
      return r;
    };

    // Жёсткое правило: у группы в день не должно быть «окон» (отдельно для числителя и знаменателя)
    const gapAt = (gid: string, d: number): boolean => {
      const list = G.get(`${gid}|${d}`);
      if (!list || list.length < 2) return false;
      return [1, 2].some((w) => Scheduler.hasGap(list.filter((o) => !o.week || o.week === w).map((o) => o.slot)));
    };

    const tgBlockers = (l: Lesson, d: number, s: number): Lesson[] => {
      const ld = this.loads.get(l.load_id)!;
      const out = new Set<Lesson>();
      for (const o of T.get(`${ld.teacher_id}|${d}`) ?? [])
        if (o !== l && o.slot === s && weekOverlap(o.week, l.week)) out.add(o);
      for (const g of ld.group_ids)
        for (const o of G.get(`${g}|${d}`) ?? [])
          if (o !== l && o.slot === s && weekOverlap(o.week, l.week) && !(o.subgroup && l.subgroup && o.subgroup !== l.subgroup)) out.add(o);
      return [...out];
    };
    const roomBusy = (l: Lesson, d: number, s: number, rid: string) =>
      (R.get(`${rid}|${d}`) ?? []).some((o) => o !== l && o.slot === s && weekOverlap(o.week, l.week));
    const pickRoom = (l: Lesson, d: number, s: number): Room | null =>
      roomsFor(l).find((r) => !roomBusy(l, d, s, r.id)) ?? null;

    // Стоимость (чем меньше, тем лучше)
    const tCost = (tid: string, d: number) => {
      const list = T.get(`${tid}|${d}`);
      if (!list || !list.length) return 0;
      const t = this.teachers.get(tid)!;
      const slots = [...new Set(list.map((x) => x.slot))].sort((a, b) => a - b);
      const gaps = slots[slots.length - 1] - slots[0] + 1 - slots.length;
      let c = gaps * (t.no_gaps ? 5 : 1.2);
      if (list.length > t.max_per_day) c += (list.length - t.max_per_day) * 10;
      return c;
    };
    const gCost = (gid: string, d: number) => {
      const list = G.get(`${gid}|${d}`);
      if (!list || !list.length) return 0;
      const n = new Set(list.map((x) => x.slot)).size;
      return n * n * 0.35 + (n > 4 ? (n - 4) * 6 : 0);
    };
    const dCost = (l: Lesson, d: number) => {
      const n = (D.get(`${l.load_id}|${l.subgroup}|${d}`) ?? []).length;
      return n > 1 ? ((n * (n - 1)) / 2) * 4 : 0;
    };
    const lCost = (l: Lesson, d: number, s: number, room: string | null) => {
      const ld = this.loads.get(l.load_id)!;
      const t = this.teachers.get(ld.teacher_id)!;
      let c = 0;
      if (t.avoid_days.includes(d)) c += 8;
      if (t.pref_days.length && !t.pref_days.includes(d)) c += 3;
      const key = `${d}:${s}`;
      if (t.avoid_slots?.includes(key)) c += 6;
      if (t.pref_slots?.length && !t.pref_slots.includes(key)) c += 2;
      const si = this.shiftIndex(s);
      if (si >= 5) c += 2;
      if (si === 0) c += 0.5;
      const r = room ? this.rooms.get(room) : undefined;
      if (r) c += r.capacity / 400;
      return c;
    };
    const dayEnergy = (l: Lesson, d: number) => {
      const ld = this.loads.get(l.load_id)!;
      return tCost(ld.teacher_id, d) + ld.group_ids.reduce((a, g) => a + gCost(g, d), 0) + dCost(l, d);
    };

    const setPos = (l: Lesson, d: number, s: number, room: string | null) => {
      idxDel(l);
      l.day = d; l.slot = s; l.room_id = room;
      idxAdd(l);
    };

    /** Жадная постановка пары в самую дешёвую допустимую позицию. */
    const placeBest = (l: Lesson, avoid?: { d: number; s: number }): boolean => {
      const lgroups = this.loads.get(l.load_id)!.group_ids;
      let best: { c: number; d: number; s: number; room: Room } | null = null;
      for (let d = 0; d < DAYS.length; d++) {
        for (let s = 0; s < this.slotCount; s++) {
          if (avoid && avoid.d === d && avoid.s === s) continue;
          if (!this.groupsAllowSlot(lgroups, s)) continue;
          if (tgBlockers(l, d, s).length) continue;
          const room = pickRoom(l, d, s);
          if (!room) continue;
          const before = dayEnergy(l, d);
          l.day = d; l.slot = s; l.room_id = room.id;
          idxAdd(l);
          const window = lgroups.some((g) => gapAt(g, d));
          const c = dayEnergy(l, d) - before + lCost(l, d, s, room.id) + Math.random() * 0.01;
          idxDel(l);
          if (window) continue;
          if (!best || c < best.c) best = { c, d, s, room };
        }
      }
      l.day = -1; l.slot = -1; l.room_id = null;
      if (!best) return false;
      l.day = best.d; l.slot = best.s; l.room_id = best.room.id;
      idxAdd(l);
      this.lessons.push(l);
      return true;
    };
    const unplace = (l: Lesson) => {
      idxDel(l);
      this.lessons.splice(this.lessons.indexOf(l), 1);
    };

    // 1. Закреплённые пары остаются как есть
    kept.forEach((l) => { this.lessons.push(l); idxAdd(l); });

    // 2. Список того, что надо разместить (с учётом пар в неделю и подгрупп)
    const todo: Lesson[] = [];
    for (const ld of this.ds.loads) {
      const sj = this.loadSubject(ld);
      const perWeek = Math.max(1, sj?.per_week ?? 1);
      for (const sub of ld.subgroups ? [1, 2] : [0]) {
        const have = kept.filter((k) => k.load_id === ld.id && k.subgroup === sub).length;
        for (let i = have; i < perWeek; i++) {
          todo.push({
            id: crypto.randomUUID(), load_id: ld.id, subgroup: sub, day: -1, slot: -1,
            room_id: null, week: ld.week_pattern ?? 0, pinned: false, starts_from: null,
            semester_id: this.semester?.id ?? null,
          });
        }
      }
    }
    const difficulty = (l: Lesson) => {
      const ld = this.loads.get(l.load_id)!;
      const sj = this.loadSubject(ld);
      return ld.group_ids.length * 4 + (sj?.room_need ? 3 : 0) - roomsFor(l).length * 0.3;
    };
    todo.sort((a, b) => difficulty(b) - difficulty(a));

    // 3. Жадное размещение
    const failed: Lesson[] = [];
    for (const l of todo) if (!placeBest(l)) failed.push(l);

    // 4. Ремонт: вытесняем одну чужую пару и пробуем переставить её в другое место
    for (const u of [...failed]) {
      let done = false;
      outer: for (let d = 0; d < DAYS.length; d++) {
        for (let s = 0; s < this.slotCount; s++) {
          if (!this.groupsAllowSlot(this.loads.get(u.load_id)!.group_ids, s)) continue;
          const bl = tgBlockers(u, d, s);
          if (bl.length !== 1 || bl[0].pinned) continue;
          const b = bl[0];
          const bd = b.day, bs = b.slot, br = b.room_id;
          unplace(b);
          const room = pickRoom(u, d, s);
          if (room && !tgBlockers(u, d, s).length) {
            u.day = d; u.slot = s; u.room_id = room.id;
            idxAdd(u); this.lessons.push(u);
            b.day = -1; b.slot = -1; b.room_id = null;
            if (placeBest(b, { d, s })) {
              const gs = new Set([...this.loads.get(u.load_id)!.group_ids, ...this.loads.get(b.load_id)!.group_ids]);
              const dd = new Set([d, bd, b.day]);
              if (![...gs].some((g) => [...dd].some((x) => gapAt(g, x)))) { done = true; break outer; }
              unplace(b);
            }
            unplace(u);
            u.day = -1; u.slot = -1; u.room_id = null;
          }
          b.day = bd; b.slot = bs; b.room_id = br;
          idxAdd(b); this.lessons.push(b);
        }
      }
      if (done) failed.splice(failed.indexOf(u), 1);
    }

    // 5. Улучшение: имитация отжига перемещениями одной пары
    const movable = this.lessons.filter((l) => !l.pinned);
    let iter = 0;
    while (movable.length && Date.now() - t0 < budget && iter < 200000) {
      iter++;
      const frac = (Date.now() - t0) / budget;
      const temp = 2.5 * (1 - frac) + 0.05;
      const l = movable[Math.floor(Math.random() * movable.length)];
      const nd = Math.floor(Math.random() * DAYS.length);
      const ns = Math.floor(Math.random() * this.slotCount);
      if (nd === l.day && ns === l.slot) continue;
      if (!this.groupsAllowSlot(this.loads.get(l.load_id)!.group_ids, ns)) continue;
      if (tgBlockers(l, nd, ns).length) continue;
      const od = l.day, os = l.slot, or = l.room_id;
      const days = od === nd ? [od] : [od, nd];
      const before = days.reduce((a, d) => a + dayEnergy(l, d), 0) + lCost(l, od, os, or);
      const nr = pickRoom(l, nd, ns);
      if (!nr) continue;
      setPos(l, nd, ns, nr.id);
      if (this.loads.get(l.load_id)!.group_ids.some((g) => gapAt(g, od) || gapAt(g, nd))) {
        setPos(l, od, os, or);
        continue;
      }
      const after = days.reduce((a, d) => a + dayEnergy(l, d), 0) + lCost(l, nd, ns, nr.id);
      const delta = after - before;
      if (delta > 0 && Math.random() >= Math.exp(-delta / temp)) setPos(l, od, os, or);
    }

    this.audit();
  }

  // ───────────────────────────── проверка ─────────────────────────────

  /** Подходящие аудитории для нагрузки (вместимость и тип). */
  roomsForLoad(ld: Load, sub: number): Room[] {
    const sj = this.loadSubject(ld);
    const n = this.loadStudents(ld, sub);
    return this.ds.rooms.filter((x) => x.capacity >= n && (!sj?.room_need || x.type === sj.room_need));
  }

  /** Сколько занятий должно быть в неделю у нагрузки (на одну подгруппу). */
  expectedPerLoad(ld: Load): number {
    return Math.max(1, this.loadSubject(ld)?.per_week ?? 1);
  }

  /** Общее число занятий, которые нужно разместить. */
  totalExpected(): number {
    return this.ds.loads.reduce((a, ld) => a + this.expectedPerLoad(ld) * (ld.subgroups ? 2 : 1), 0);
  }

  private reportUnplaced(): void {
    for (const ld of this.ds.loads) {
      for (const sub of ld.subgroups ? [1, 2] : [0]) {
        const placed = this.lessons.filter((l) => l.load_id === ld.id && l.subgroup === sub).length;
        const lack = this.expectedPerLoad(ld) - placed;
        if (lack <= 0) continue;
        const sj = this.loadSubject(ld);
        const t = this.loadTeacher(ld);
        const gr = ld.group_ids.map((g) => this.group(g)?.name ?? '?').join(', ');
        const need = this.loadStudents(ld, sub);
        const shifts = new Set(ld.group_ids.map((g) => this.group(g)?.shift ?? 0).filter((x) => x));
        const why = shifts.size > 1
          ? 'группы потока закреплены за разными сменами'
          : this.roomsForLoad(ld, sub).length
          ? 'нет свободного времени, при котором преподаватель, группы и аудитория свободны и у групп не возникает окон'
          : `нет аудитории${sj?.room_need ? ` типа «${sj.room_need}»` : ''} вместимостью не менее ${need} мест`;
        this.log.push({
          kind: 'error',
          message: `Не размещено${lack > 1 ? ` (${lack} пар)` : ''}: ${sj?.name ?? '—'} (${TYPE[sj?.type ?? ''] ?? ''}), ${t?.name ?? '—'}, ${gr}${sub ? `, подгруппа ${sub}` : ''} — ${why}.`,
        });
      }
    }
  }

  audit(): void {
    this.log = [];
    this.reportUnplaced();
    const push = (message: string) => this.log.push({ kind: 'warning', message });
    const slotName = (d: number, s: number) => `${DAYS[d]}, ${s + 1} пара`;

    for (const t of this.ds.teachers) {
      const ls = this.lessons.filter((l) => this.load(l.load_id)?.teacher_id === t.id);
      for (const l of ls) {
        if (t.avoid_days.includes(l.day))
          push(`${t.name}: занятие в нежелательный день (${slotName(l.day, l.slot)}) — не удалось избежать из-за занятости аудиторий и групп.`);
        if (t.avoid_slots?.includes(`${l.day}:${l.slot}`))
          push(`${t.name}: занятие в нежелательное время (${slotName(l.day, l.slot)}).`);
      }
      if (t.pref_days.length) {
        const outside = ls.filter((l) => !t.pref_days.includes(l.day)).length;
        if (outside) push(`${t.name}: ${outside} зан. вне желаемых дней (${t.pref_days.map((d) => DAYS[d]).join(', ')}).`);
      }
      if (t.pref_slots?.length) {
        const outside = ls.filter((l) => !t.pref_slots.includes(`${l.day}:${l.slot}`)).length;
        if (outside) push(`${t.name}: ${outside} зан. не попали в желаемые пары.`);
      }
      for (let d = 0; d < DAYS.length; d++) {
        const slots = [...new Set(ls.filter((l) => l.day === d).map((l) => l.slot))].sort((a, b) => a - b);
        if (t.no_gaps && slots.length > 1 && slots[slots.length - 1] - slots[0] + 1 > slots.length)
          push(`${t.name}: «окно» в ${DAYS[d]} при запрете окон.`);
        const n = ls.filter((l) => l.day === d).length;
        if (n > t.max_per_day) push(`${t.name}: ${n} пар в ${DAYS[d]} при лимите ${t.max_per_day}.`);
      }
      const hours = ls.reduce((a, l) => a + (l.week ? 0.5 : 1) * 2 * this.weeks, 0);
      if (hours > t.hours)
        push(`${t.name}: нагрузка ${Math.round(hours)} ч. за семестр (${this.weeks} нед.) превышает лимит ${t.hours} ч.`);
    }

    for (const g of this.ds.groups) {
      for (let d = 0; d < DAYS.length; d++) {
        if (this.groupHasGap(g.id, d))
          this.log.push({ kind: 'error', message: `Окно у группы ${g.name} в ${DAYS[d]}: между парами есть свободная пара.` });
      }
    }

    for (const l of this.lessons) {
      const c = this.conflicts(l, l.day, l.slot, l.room_id, false);
      if (c.length)
        this.log.push({ kind: 'error', message: `Конфликт: ${c.join(', ')} — ${this.lessonName(l)}, ${slotName(l.day, l.slot)}.` });
    }
  }
}
