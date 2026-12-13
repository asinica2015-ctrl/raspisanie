"""CP-SAT модель расписания.

Жёсткие условия (нельзя нарушать):
  • преподаватель, группа и аудитория не заняты двумя занятиями одновременно
    (числитель и знаменатель — разные недели; подгруппы друг другу не мешают);
  • вместимость и тип аудитории;
  • у группы нет «окон» между парами в течение дня (отдельно для числителя и знаменателя);
  • группа учится только в пары своей смены;
  • закреплённые пары остаются на месте.
Мягкие условия (минимизируются штрафом): пожелания преподавателей, окна у преподавателей,
лимит пар в день, равномерность нагрузки групп, разнесение пар одной нагрузки по дням.
Если занятие поставить нельзя, оно остаётся неразмещённым (большой штраф), а не ломает всю задачу.
"""
from __future__ import annotations

import math
import os
import time
import uuid
from datetime import date
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Callable, Optional

from ortools.sat.python import cp_model

DAYS = 6
DEFAULT_SLOTS = 7
MAX_ROOM_CANDIDATES = int(os.getenv("MAX_ROOM_CANDIDATES", "12"))
W_SKIP = 100_000  # штраф за неразмещённое занятие (в сотых долях «очков»)
TYPE_NAMES = {"lec": "Лекция", "pr": "Практ.", "lab": "Лаб.", "sem": "Семинар"}


@dataclass
class Lesson:
    id: str
    load_id: str
    sub: int
    week: int
    groups: list[str]
    teacher: str
    rooms: list[str]
    slots: list[int]
    fixed: Optional[tuple[int, int, Optional[str]]] = None  # (день, пара, аудитория) для закреплённых
    starts_from: Optional[str] = None
    hint: Optional[tuple[int, int, Optional[str]]] = None  # текущее положение — подсказка решателю


@dataclass
class Prepared:
    semester_id: Optional[str]
    slot_count: int
    shift_of: list[int]
    lessons: list[Lesson]
    groups: dict
    teachers: dict
    rooms: dict
    subjects: dict
    loads: dict
    notes: list[str]  # причины, по которым часть занятий заведомо не поместится
    weeks: int = 16
    need_hours: dict = field(default_factory=dict)  # преподаватель -> часов нужно по всей нагрузке

    def hours_of(self, week: int) -> int:
        """Академические часы за семестр: пара = 2 ч. каждую неделю; числитель/знаменатель — через неделю."""
        return (1 if week else 2) * self.weeks

    def hours_limit(self, teacher_id: str) -> Optional[int]:
        h = (self.teachers.get(teacher_id) or {}).get("hours") or 0
        return h if h > 0 else None  # 0 или пусто — без ограничения


def type_ok(subjects: dict, ld: dict, room: dict) -> bool:
    """Явно закреплённая за дисциплиной аудитория заменяет требование к типу аудитории."""
    sj = subjects.get(ld["subject_id"], {})
    need = sj.get("room_need") or ""
    return room["id"] in (sj.get("fixed_rooms") or []) or not need or room["type"] == need


def room_restriction(subjects: dict, teachers: dict, rooms: dict, ld: dict, room: dict) -> Optional[str]:
    """Причина, по которой аудитория недоступна из-за закрепления за кафедрой/дисциплиной (None — доступна)."""
    sj = subjects.get(ld["subject_id"], {})
    fixed = [x for x in (sj.get("fixed_rooms") or []) if x in rooms]
    if fixed and room["id"] not in fixed:
        return "Дисциплина проводится в других аудиториях"
    rs = room.get("reserved_subjects") or []
    rd = room.get("reserved_depts") or []
    if rs or rd:
        dept = (teachers.get(ld["teacher_id"]) or {}).get("dept") or ""
        if ld["subject_id"] not in rs and not (dept and dept in rd):
            return "Аудитория закреплена за другой кафедрой или дисциплиной"
    return None


def semester_weeks(rows: dict, semester_id: Optional[str]) -> int:
    for sm in rows.get("semesters") or []:
        if sm["id"] == semester_id:
            a, b = date.fromisoformat(sm["start_date"]), date.fromisoformat(sm["end_date"])
            return max(1, math.ceil(((b - a).days + 1) / 7))
    return 16


def prepare(rows: dict, keep_pinned: bool, semester_id: Optional[str]) -> Prepared:
    bells = sorted(rows.get("bells") or [], key=lambda b: b["slot"])
    slot_count = (bells[-1]["slot"] + 1) if bells else DEFAULT_SLOTS
    shift_of = [1] * slot_count
    for b in bells:
        shift_of[b["slot"]] = b.get("shift", 1) or 1

    groups = {g["id"]: g for g in rows["groups"]}
    teachers = {t["id"]: t for t in rows["teachers"]}
    rooms = {r["id"]: r for r in rows["rooms"]}
    subjects = {s["id"]: s for s in rows["subjects"]}
    loads = {l["id"]: l for l in rows["loads"]}
    notes: list[str] = []

    def students(load, sub):
        total = sum(groups[g]["students"] for g in load["group_ids"] if g in groups)
        return math.ceil(total / 2) if sub else total

    def room_candidates(load, sub):
        n = students(load, sub)
        ok = [r for r in rows["rooms"]
              if r["capacity"] >= n and type_ok(subjects, load, r) and not room_restriction(subjects, teachers, rooms, load, r)]
        ok.sort(key=lambda r: r["capacity"])
        return [r["id"] for r in ok[:MAX_ROOM_CANDIDATES]]

    def allowed_slots(load):
        out = []
        for s in range(slot_count):
            if all((groups.get(g, {}).get("shift", 0) in (0, shift_of[s])) for g in load["group_ids"]):
                out.append(s)
        return out

    pinned = []
    if keep_pinned:
        for l in rows.get("lessons", []):
            if l.get("pinned") and l["load_id"] in loads and l.get("day", -1) >= 0:
                pinned.append(l)
    lessons: list[Lesson] = []
    have = defaultdict(int)
    for l in pinned:
        ld = loads[l["load_id"]]
        have[(ld["id"], l["subgroup"])] += 1
        lessons.append(Lesson(
            id=l["id"], load_id=ld["id"], sub=l["subgroup"], week=l["week"], groups=list(ld["group_ids"]),
            teacher=ld["teacher_id"], rooms=[l["room_id"]] if l.get("room_id") else [], slots=[l["slot"]],
            fixed=(l["day"], l["slot"], l.get("room_id")), starts_from=l.get("starts_from"),
        ))
    for ld in rows["loads"]:
        sj = subjects.get(ld["subject_id"], {})
        per_week = max(1, sj.get("per_week", 1) or 1)
        for sub in ([1, 2] if ld.get("subgroups") else [0]):
            for _ in range(have[(ld["id"], sub)], per_week):
                lessons.append(Lesson(
                    id=str(uuid.uuid4()), load_id=ld["id"], sub=sub, week=ld.get("week_pattern", 0) or 0,
                    groups=list(ld["group_ids"]), teacher=ld["teacher_id"],
                    rooms=room_candidates(ld, sub), slots=allowed_slots(ld),
                ))
    # Тёплый старт: текущее (непривязанное) расписание подсказывает решателю стартовое решение
    pool = defaultdict(list)
    for l in rows.get("lessons", []):
        if l["load_id"] in loads and l.get("day", -1) >= 0 and not (keep_pinned and l.get("pinned")):
            pool[(l["load_id"], l["subgroup"], l["week"])].append(l)
    for l in lessons:
        if l.fixed:
            continue
        bucket = pool.get((l.load_id, l.sub, l.week))
        if bucket:
            h = bucket.pop()
            l.hint = (h["day"], h["slot"], h.get("room_id"))
    weeks = semester_weeks(rows, semester_id)
    need: dict = defaultdict(int)
    for ld in rows["loads"]:
        per_week = max(1, (subjects.get(ld["subject_id"], {}).get("per_week", 1) or 1))
        n = per_week * (2 if ld.get("subgroups") else 1)
        need[ld["teacher_id"]] += n * ((1 if (ld.get("week_pattern") or 0) else 2) * weeks)
    return Prepared(semester_id, slot_count, shift_of, lessons, groups, teachers, rooms, subjects, loads, notes,
                    weeks=weeks, need_hours=dict(need))


def _unplaced_reason(p: Prepared, l: Lesson) -> str:
    ld = p.loads[l.load_id]
    sj = p.subjects.get(ld["subject_id"], {})
    shifts = {p.groups[g].get("shift", 0) for g in ld["group_ids"] if g in p.groups} - {0}
    if len(shifts) > 1:
        return "группы потока закреплены за разными сменами"
    n = sum(p.groups[g]["students"] for g in ld["group_ids"] if g in p.groups)
    n = math.ceil(n / 2) if l.sub else n
    physical = [r for r in p.rooms.values() if r["capacity"] >= n and type_ok(p.subjects, ld, r)]
    if not physical:
        need = sj.get("room_need")
        return f"нет аудитории{(' типа «' + need + '»') if need else ''} вместимостью не менее {n} мест"
    if not l.rooms and [x for x in (sj.get("fixed_rooms") or []) if x in p.rooms]:
        return f"аудитории, закреплённые за дисциплиной, не подходят по вместимости (нужно не менее {n} мест)"
    if not l.rooms:
        return "все подходящие аудитории закреплены за другими кафедрами или дисциплинами (или не входят в список аудиторий дисциплины)"
    if not l.slots:
        return "нет пар в смене, закреплённой за группами"
    lim = p.hours_limit(l.teacher)
    if lim is not None and p.need_hours.get(l.teacher, 0) > lim:
        return f"лимит часов преподавателя исчерпан (нужно {p.need_hours[l.teacher]} ч., лимит {lim} ч.)"
    return "нет свободного времени, при котором преподаватель, группы и аудитория свободны и у групп не возникает окон"


def solve(
    p: Prepared,
    time_limit: float = 60.0,
    on_progress: Optional[Callable[[str], None]] = None,
    register_solver: Optional[Callable[[cp_model.CpSolver], None]] = None,
) -> dict:
    t0 = time.time()
    L = p.lessons
    S = max(p.slot_count, max((l.fixed[1] + 1 for l in L if l.fixed), default=0))
    shift_of = p.shift_of + [1] * (S - len(p.shift_of))
    shift_index = [sum(1 for k in range(s) if shift_of[k] == shift_of[s]) for s in range(S)]
    has_alt = any(l.week for l in L)
    W = (1, 2) if has_alt else (1,)
    member = lambda l, w: (not l.week) or l.week == w  # noqa: E731

    m = cp_model.CpModel()
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    skip: dict[int, cp_model.IntVar] = {}
    by_l: dict[int, list] = defaultdict(list)
    T = defaultdict(list)  # (teacher,d,s) -> [(i,var)]
    G = defaultdict(list)  # (group,d,s) -> [(i,var)]

    for i, l in enumerate(L):
        if l.fixed:
            d, s, _ = l.fixed
            v = m.NewBoolVar(f"x{i}_{d}_{s}")
            m.Add(v == 1)
            x[i, d, s] = v
        elif l.rooms and l.slots:
            for d in range(DAYS):
                for s in l.slots:
                    x[i, d, s] = m.NewBoolVar(f"x{i}_{d}_{s}")
    for (i, d, s), v in x.items():
        by_l[i].append((d, s, v))
        T[L[i].teacher, d, s].append((i, v))
        for g in L[i].groups:
            G[g, d, s].append((i, v))
    for i, l in enumerate(L):
        sk = m.NewBoolVar(f"skip{i}")
        skip[i] = sk
        if l.fixed:
            m.Add(sk == 0)
        m.Add(sum(v for _, _, v in by_l[i]) + sk == 1)

    hinted = 0
    for i, l in enumerate(L):
        if l.hint and not l.fixed and by_l[i]:
            hd, hs, _ = l.hint
            if any((d, s) == (hd, hs) for d, s, _v in by_l[i]):
                hinted += 1
                for d, s, v in by_l[i]:
                    m.AddHint(v, 1 if (d, s) == (hd, hs) else 0)
                m.AddHint(skip[i], 0)

    # ── жёсткое: лимит часов преподавателя за семестр ──────────────────────
    by_teacher: dict[str, list[int]] = defaultdict(list)
    for i, l in enumerate(L):
        by_teacher[l.teacher].append(i)
    for t, idxs in by_teacher.items():
        lim = p.hours_limit(t)
        if lim is None:
            continue
        w = {i: p.hours_of(L[i].week) for i in idxs}
        cap = max(lim, sum(v for i, v in w.items() if L[i].fixed))  # закреплённые пары лимит не нарушают сами по себе
        if sum(w.values()) > cap:
            m.Add(sum(v * skip[i] for i, v in w.items()) >= sum(w.values()) - cap)

    # ── жёсткие условия: преподаватель, группа ─────────────────────────────
    for (t, d, s), lst in T.items():
        for w in W:
            vs = [v for i, v in lst if member(L[i], w)]
            if len(vs) > 1:
                m.AddAtMostOne(vs)
    for (g, d, s), lst in G.items():
        for w in W:
            mem = [(i, v) for i, v in lst if member(L[i], w)]
            zero = [v for i, v in mem if L[i].sub == 0]
            one = [v for i, v in mem if L[i].sub == 1]
            two = [v for i, v in mem if L[i].sub == 2]
            if one or two:
                if len(zero + one) > 1:
                    m.AddAtMostOne(zero + one)
                if len(zero + two) > 1:
                    m.AddAtMostOne(zero + two)
            elif len(zero) > 1:
                m.AddAtMostOne(zero)

    def occupancy(key_fn, entity, d, w):
        """Булевы «занята ли пара s» для сущности (группа/преподаватель) в день d, неделя w."""
        occ = []
        for s in range(S):
            vs = [v for i, v in key_fn[entity, d, s] if member(L[i], w)] if (entity, d, s) in key_fn else []
            if not vs:
                occ.append(None)
            elif len(vs) == 1:
                occ.append(vs[0])
            else:
                o = m.NewBoolVar("")
                m.AddMaxEquality(o, vs)
                occ.append(o)
        return occ

    def block_starts(occ):
        """Переменные «здесь начинается блок занятых пар»; sum(starts) = число блоков."""
        starts = []
        for s, o in enumerate(occ):
            if o is None:
                continue
            st = m.NewBoolVar("")
            prev = occ[s - 1] if s > 0 and occ[s - 1] is not None else 0
            m.Add(st >= o - prev)
            starts.append(st)
        return starts

    obj: list[tuple[int, cp_model.IntVar]] = [(W_SKIP, skip[i]) for i in range(len(L))]
    groups_seen = {g for l in L for g in l.groups}
    teachers_seen = {l.teacher for l in L}

    # ── жёсткое: у групп нет окон; мягкое: равномерная нагрузка ─────────────
    for g in groups_seen:
        for d in range(DAYS):
            for wi, w in enumerate(W):
                occ = occupancy(G, g, d, w)
                present = [o for o in occ if o is not None]
                if len(present) < 2:
                    continue
                starts = block_starts(occ)
                m.Add(sum(starts) <= 1)
                if wi == 0:
                    n = len(present)
                    cnt = m.NewIntVar(0, n, "")
                    m.Add(cnt == sum(present))
                    ge = [m.NewBoolVar("") for _ in range(n)]
                    for k in range(1, n):
                        m.AddImplication(ge[k], ge[k - 1])
                    m.Add(sum(ge) == cnt)
                    for k, gv in enumerate(ge, start=1):
                        c = 35 * (2 * k - 1) + (600 if k > 4 else 0)
                        obj.append((c, gv))

    # ── мягкое: преподаватели ──────────────────────────────────────────────
    for t in teachers_seen:
        tr = p.teachers.get(t, {})
        gap_w = 600 if tr.get("no_gaps") else 150
        for d in range(DAYS):
            for w in W:
                occ = occupancy(T, t, d, w)
                present = [o for o in occ if o is not None]
                if len(present) < 2:
                    continue
                starts = block_starts(occ)
                anyocc = m.NewBoolVar("")
                m.AddMaxEquality(anyocc, present)
                extra = m.NewIntVar(0, len(starts), "")
                m.Add(extra >= sum(starts) - anyocc)
                obj.append((gap_w, extra))
            allv = [v for s in range(S) for i, v in T.get((t, d, s), [])]
            mx = tr.get("max_per_day", 4) or 4
            if len(allv) > mx:
                ex = m.NewIntVar(0, len(allv), "")
                m.Add(ex >= sum(allv) - mx)
                obj.append((1000, ex))

    # ── мягкое: пожелания по дням и парам; разнесение пар одной нагрузки ───
    for (i, d, s), v in x.items():
        l = L[i]
        if l.fixed:
            continue
        tr = p.teachers.get(l.teacher, {})
        c = 0
        if d in (tr.get("avoid_days") or []):
            c += 800
        if (tr.get("pref_days") or []) and d not in tr["pref_days"]:
            c += 300
        key = f"{d}:{s}"
        if key in (tr.get("avoid_slots") or []):
            c += 600
        if (tr.get("pref_slots") or []) and key not in tr["pref_slots"]:
            c += 200
        si = shift_index[s]
        if si >= 5:
            c += 200
        if si == 0:
            c += 50
        if c:
            obj.append((c, v))
    dup_groups = defaultdict(list)
    for i, l in enumerate(L):
        dup_groups[l.load_id, l.sub].append(i)
    for key, idxs in dup_groups.items():
        if len(idxs) < 2:
            continue
        for d in range(DAYS):
            vs = [v for i in idxs for (dd, s, v) in by_l[i] if dd == d]
            if len(vs) > 1:
                ex = m.NewIntVar(0, len(idxs), "")
                m.Add(ex >= sum(vs) - 1)
                obj.append((400, ex))

    # ── жёсткое: аудитории (точное назначение + запрет пересечений) ─────────
    y: dict[tuple[int, str], cp_model.IntVar] = {}
    tvar: dict[int, cp_model.IntVar] = {}
    room_iv: dict[tuple[str, int], list] = defaultdict(list)
    for i, l in enumerate(L):
        if not by_l[i]:
            continue
        ys = []
        for r in l.rooms:
            yv = m.NewBoolVar(f"y{i}_{r}")
            y[i, r] = yv
            ys.append(yv)
            if l.hint and not l.fixed:
                m.AddHint(yv, 1 if r == l.hint[2] else 0)
            cap = p.rooms[r]["capacity"] if r in p.rooms else 0
            if not l.fixed:
                obj.append((max(0, cap // 4), yv))
        if l.fixed and not l.rooms:
            m.Add(skip[i] == 0)  # закреплённая пара без аудитории: время занято, аудитория не нужна
            continue
        m.Add(sum(ys) + skip[i] == 1) if ys else m.Add(skip[i] == 1)
        if l.fixed:
            # закреплённая аудитория фиксируется
            for r in l.rooms:
                m.Add(y[i, r] == 1)
        tv = m.NewIntVar(0, DAYS * S - 1, f"t{i}")
        m.Add(tv == sum((d * S + s) * v for d, s, v in by_l[i]))
        tvar[i] = tv
        for r in l.rooms:
            iv = m.NewOptionalFixedSizeIntervalVar(tv, 1, y[i, r], f"iv{i}_{r}")
            for w in W:
                if member(l, w):
                    room_iv[r, w].append(iv)
    for (r, w), ivs in room_iv.items():
        if len(ivs) > 1:
            m.AddNoOverlap(ivs)

    m.Minimize(sum(c * v for c, v in obj))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = float(time_limit)
    solver.parameters.num_workers = max(1, min(8, os.cpu_count() or 1))
    solver.parameters.random_seed = 1
    if hinted:
        solver.parameters.repair_hint = True

    class CB(cp_model.CpSolverSolutionCallback):
        def __init__(self):
            super().__init__()
            self.n = 0
            self.last = 0.0
            self.first = None

        def on_solution_callback(self):
            self.n += 1
            now = time.time()
            if self.first is None:
                self.first = (round(now - t0, 1), self.ObjectiveValue() / 100)
            if on_progress and now - self.last >= 2.0:
                self.last = now
                un = sum(self.Value(skip[i]) for i in skip)
                on_progress(f"решение №{self.n}: не размещено {un}, штраф {self.ObjectiveValue() / 100:.1f}, {now - t0:.0f} с")

    if hinted:
        # Фаза 1: фиксируем текущее расписание, чтобы получить ПОЛНОЕ допустимое решение модели (со всеми
        # вспомогательными переменными). Фаза 2 стартует с него и только улучшает результат.
        warm = cp_model.CpSolver()
        warm.parameters.max_time_in_seconds = max(2.0, min(15.0, float(time_limit) * 0.15))
        warm.parameters.num_workers = 1
        warm.parameters.fix_variables_to_their_hinted_value = True
        wst = warm.Solve(m)
        if wst in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            sol = warm.ResponseProto().solution
            m.ClearHints()
            for idx, val in enumerate(sol):
                m.AddHint(m.GetIntVarFromProtoIndex(idx), val)
            solver.parameters.max_time_in_seconds = max(1.0, float(time_limit) - (time.time() - t0))
            solver.parameters.repair_hint = False
        else:
            m.ClearHints()
            hinted = 0
    if register_solver:
        register_solver(solver)
    cb = CB()
    status = solver.Solve(m, cb)
    name = solver.StatusName(status)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {"status": name, "rows": [], "unplaced": [], "placed": 0, "total": len(L), "error": "решение не найдено"}

    rows, unplaced = [], []
    for i, l in enumerate(L):
        if solver.Value(skip[i]):
            ld = p.loads[l.load_id]
            sj = p.subjects.get(ld["subject_id"], {})
            tn = p.teachers.get(l.teacher, {}).get("name", "—")
            gn = ", ".join(p.groups[g]["name"] for g in l.groups if g in p.groups)
            unplaced.append(
                f"Не размещено: {sj.get('name', '—')} ({TYPE_NAMES.get(sj.get('type', ''), '')}), {tn}, {gn}"
                f"{', подгруппа ' + str(l.sub) if l.sub else ''} — {_unplaced_reason(p, l)}."
            )
            continue
        if l.fixed:
            continue  # закреплённые уже в базе
        d, s = next((d, s) for d, s, v in by_l[i] if solver.Value(v))
        room = next((r for r in l.rooms if solver.Value(y[i, r])), None)
        rows.append({
            "id": l.id, "load_id": l.load_id, "subgroup": l.sub, "day": d, "slot": s, "room_id": room,
            "week": l.week, "pinned": False, "starts_from": None, "semester_id": p.semester_id,
        })
    placed = len(L) - len(unplaced)
    return {
        "status": name, "rows": rows, "unplaced": unplaced, "placed": placed, "total": len(L),
        "objective": solver.ObjectiveValue() / 100, "bound": solver.BestObjectiveBound() / 100,
        "seconds": round(time.time() - t0, 1), "first": cb.first, "hinted": hinted,
    }


def verify(p: Prepared, new_rows: list[dict], existing_pinned: list[dict]) -> list[str]:
    """Независимая проверка жёстких условий по готовому расписанию. Пустой список — всё хорошо."""
    errs: list[str] = []
    allr = [dict(r) for r in existing_pinned] + [dict(r) for r in new_rows]
    wo = lambda a, b: (not a) or (not b) or a == b  # noqa: E731
    for a in range(len(allr)):
        for b in range(a + 1, len(allr)):
            A, B = allr[a], allr[b]
            if A["day"] != B["day"] or A["slot"] != B["slot"] or not wo(A["week"], B["week"]):
                continue
            la, lb = p.loads[A["load_id"]], p.loads[B["load_id"]]
            if A.get("room_id") and A.get("room_id") == B.get("room_id"):
                errs.append("Аудитория занята дважды")
            if la["teacher_id"] == lb["teacher_id"]:
                errs.append("Преподаватель занят дважды")
            if set(la["group_ids"]) & set(lb["group_ids"]) and not (A["subgroup"] and B["subgroup"] and A["subgroup"] != B["subgroup"]):
                errs.append("Группа занята дважды")
    for r in allr:
        ld = p.loads[r["load_id"]]
        for g in ld["group_ids"]:
            sh = p.groups[g].get("shift", 0)
            if sh and sh != p.shift_of[r["slot"]]:
                errs.append("Занятие не в смену группы")
        rm = p.rooms.get(r.get("room_id"))
        if rm:
            n = sum(p.groups[g]["students"] for g in ld["group_ids"])
            n = math.ceil(n / 2) if r["subgroup"] else n
            if rm["capacity"] < n or not type_ok(p.subjects, ld, rm):
                errs.append("Аудитория не подходит по вместимости/типу")
    for r in new_rows:
        ld = p.loads[r["load_id"]]
        rm = p.rooms.get(r.get("room_id"))
        if rm and room_restriction(p.subjects, p.teachers, p.rooms, ld, rm):
            errs.append("Аудитория закреплена за другой кафедрой или дисциплиной")
    fixed_ids = {r["id"] for r in existing_pinned}
    per_t: dict = defaultdict(int)
    fixed_t: dict = defaultdict(int)
    for r in allr:
        tid = p.loads[r["load_id"]]["teacher_id"]
        h = p.hours_of(r["week"])
        per_t[tid] += h
        if r["id"] in fixed_ids:
            fixed_t[tid] += h
    for tid, h in per_t.items():
        lim = p.hours_limit(tid)
        if lim is not None and h > max(lim, fixed_t[tid]):
            errs.append(f"Превышен лимит часов: {p.teachers[tid]['name']}")
    for g in p.groups:
        for d in range(DAYS):
            for w in (1, 2):
                sl = sorted({r["slot"] for r in allr if r["day"] == d and (not r["week"] or r["week"] == w)
                             and g in p.loads[r["load_id"]]["group_ids"]})
                if len(sl) > 1 and sl[-1] - sl[0] + 1 > len(sl):
                    errs.append(f"Окно у группы {p.groups[g]['name']}")
    return sorted(set(errs))


def components(p: Prepared) -> list[list[int]]:
    """Независимые части задачи: занятия, не связанные общими преподавателями, группами и аудиториями."""
    parent: dict = {}

    def find(a):
        parent.setdefault(a, a)
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    def union(a, b):
        parent[find(a)] = find(b)

    for i, l in enumerate(p.lessons):
        node = ("L", i)
        union(node, ("T", l.teacher))
        for g in l.groups:
            union(node, ("G", g))
        for r in l.rooms:
            union(node, ("R", r))
    comps: dict = defaultdict(list)
    for i in range(len(p.lessons)):
        comps[find(("L", i))].append(i)
    return list(comps.values())


def solve_all(
    p: Prepared,
    time_limit: float = 60.0,
    on_progress: Optional[Callable[[str], None]] = None,
    register_solver: Optional[Callable[[cp_model.CpSolver], None]] = None,
) -> dict:
    """Решает независимые части отдельно (быстрее и лучше на больших данных), затем объединяет результат."""
    comps = components(p)
    if len(comps) <= 1:
        return solve(p, time_limit, on_progress, register_solver)
    t0 = time.time()
    total = len(p.lessons)
    merged = {"status": "OPTIMAL", "rows": [], "unplaced": [], "placed": 0, "total": total, "objective": 0.0, "bound": 0.0}
    comps.sort(key=len, reverse=True)
    left = float(time_limit)
    remaining = total
    for k, idx in enumerate(comps, start=1):
        share = max(2.0, left * len(idx) / max(1, remaining))
        sub = Prepared(p.semester_id, p.slot_count, p.shift_of, [p.lessons[i] for i in idx],
                       p.groups, p.teachers, p.rooms, p.subjects, p.loads, p.notes)
        started = time.time()
        res = solve(sub, share, (lambda msg, k=k: on_progress(f"часть {k} из {len(comps)}: {msg}")) if on_progress else None, register_solver)
        left = max(2.0, left - (time.time() - started))
        remaining -= len(idx)
        if res.get("error"):
            return res
        merged["rows"] += res["rows"]
        merged["unplaced"] += res["unplaced"]
        merged["placed"] += res["placed"]
        merged["objective"] += res.get("objective", 0.0)
        merged["bound"] += res.get("bound", 0.0)
        if res["status"] != "OPTIMAL":
            merged["status"] = "FEASIBLE"
    merged["seconds"] = round(time.time() - t0, 1)
    merged["parts"] = len(comps)
    return merged
