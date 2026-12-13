import sys
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1]))
from tests.seed import base
from app.model import prepare, solve_all, verify

def go(rows, t=8):
    p = prepare(rows, True, "s"); r = solve_all(p, t); return p, r
def room(rows, name): return next(r for r in rows["rooms"] if r["name"] == name)
def subj(rows, name, typ): return next(s for s in rows["subjects"] if s["name"] == name and s["type"] == typ)
def tch(rows, name): return next(t for t in rows["teachers"] if t["name"] == name)

# 1. аудитория закреплена за дисциплиной: только «Философия» может занимать 2-111
rows = base(); r = room(rows, "2-111"); r["reserved_subjects"] = [subj(rows, "Философия", "lec")["id"]]
p, res = go(rows); ids = {x["id"] for x in rows["rooms"]}
used = [x for x in res["rows"] if x["room_id"] == r["id"]]
names = {p.subjects[p.loads[x["load_id"]]["subject_id"]]["name"] for x in used}
print("1) 2-111 закреплена за «Философия»: занятий в ней", len(used), "дисциплины:", names or "—", "| нарушений:", verify(p, res["rows"], []) or "нет")
assert names <= {"Философия"}

# 2. аудитории лабораторий закреплены за кафедрой ВМ → лабораторные ПМ/ИТ не помещаются, причина понятна
rows = base()
for n in ("1-106", "1-107"): room(rows, n)["reserved_depts"] = ["ВМ"]
p, res = go(rows, 6)
lab = [u for u in res["unplaced"] if "Базы данных" in u]
print("2) лаборатории за кафедрой ВМ:", len(lab), "неразмещённых «Базы данных»;", lab[0].split("—")[1].strip() if lab else "нет")
assert lab and "закреплены за другими" in lab[0]

# 3. и наоборот: лаборатории закреплены за кафедрой ПМ → «Базы данных» (Сидоров, ПМ) размещаются только там
rows = base()
for n in ("1-106", "1-107"): room(rows, n)["reserved_depts"] = ["ПМ"]
p, res = go(rows, 6)
bd = [x for x in res["rows"] if p.subjects[p.loads[x["load_id"]]["subject_id"]]["name"] == "Базы данных"]
print("3) лаборатории за кафедрой ПМ: «Базы данных» размещено", len(bd), "в", {p.rooms[x["room_id"]]["name"] for x in bd}, "| нарушений:", verify(p, res["rows"], []) or "нет")
assert bd

# 4. у дисциплины закреплена аудитория: «Высшая математика (практ.)» только в 2-110
rows = base(); s = subj(rows, "Высшая математика", "pr"); rr = room(rows, "2-110"); s["fixed_rooms"] = [rr["id"]]
p, res = go(rows, 6)
mp = [x for x in res["rows"] if x["load_id"] and p.loads[x["load_id"]]["subject_id"] == s["id"]]
print("4) «Высшая математика (практ.)» закреплена за 2-110:", len(mp), "занятий, аудитории:", {p.rooms[x["room_id"]]["name"] for x in mp})
assert {x["room_id"] for x in mp} == {rr["id"]}

# 5. закреплённая аудитория мала по вместимости → вместимость остаётся жёсткой
rows = base(); s = subj(rows, "Экономическая теория", "lec"); s["fixed_rooms"] = [room(rows, "2-109")["id"]]
p, res = go(rows, 6)
u = [x for x in res["unplaced"] if "Экономическая теория (Лекция)" in x]
print("5) лекция на 72 чел. закреплена за аудиторией на 30:", "не размещена —" if u else "РАЗМЕЩЕНА (плохо)", u[0].split("—")[1].strip() if u else "")
assert u

# 6. жёсткий лимит часов: у Мельник 3 занятия; лимит на 2 (16 нед. × 2 ч. × 2 = 64)
rows = base(); t = tch(rows, "Мельник Т.В."); t["hours"] = 64
p, res = go(rows, 8)
mine = [x for x in res["rows"] if p.loads[x["load_id"]]["teacher_id"] == t["id"]]
hrs = sum(p.hours_of(x["week"]) for x in mine)
u = [x for x in res["unplaced"] if "Мельник" in x]
print(f"6) лимит {t['hours']} ч.: размещено {len(mine)} занятий = {hrs} ч.; не размещено {len(u)}:", u[0].split("—")[1].strip() if u else "—", "| нарушений:", verify(p, res["rows"], []) or "нет")
assert hrs <= 64 and len(u) == 1

# 7. числитель/знаменатель считается за половину часов → то же занятие влезает в лимит 32
rows = base(); t = tch(rows, "Иванов А.П."); t["hours"] = 32
for l in rows["loads"]:
    if l["teacher_id"] == t["id"]: l["week_pattern"] = 1
p, res = go(rows, 5)
print("7) Иванов, лимит 32 ч., занятие только по числителю (16 ч.): размещено", sum(1 for x in res["rows"] if p.loads[x["load_id"]]["teacher_id"] == t["id"]), "из 1")

# 8. лимит 0 — без ограничения
rows = base(); tch(rows, "Иванов А.П.")["hours"] = 0
p, res = go(rows, 5)
print("8) лимит 0 (без ограничения): Иванов размещён:", any(p.loads[x["load_id"]]["teacher_id"] == tch(rows, "Иванов А.П.")["id"] for x in res["rows"]))
print("ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ")
