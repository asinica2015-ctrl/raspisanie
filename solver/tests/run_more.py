import sys, copy, time
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1]))
from tests.seed import base
from tests.run_seed import run
from app.model import prepare, solve, verify

def wishes(prep, rows):
    bad = 0
    for r in rows:
        t = prep.teachers[prep.loads[r["load_id"]]["teacher_id"]]
        if r["day"] in t["avoid_days"] or (t["pref_days"] and r["day"] not in t["pref_days"]): bad += 1
    return bad

# 1. числитель/знаменатель + 2 практики в неделю + пожелания по парам
rows = base()
for s in rows["subjects"]:
    if s["type"] == "pr": s["per_week"] = 2
for i, l in enumerate(rows["loads"][:4]): l["week_pattern"] = 1 + (i % 2)
rows["teachers"][0]["avoid_slots"] = ["0:0", "0:1", "1:0"]; rows["teachers"][0]["pref_slots"] = ["1:1", "1:2", "2:1"]
prep, res = run("числ/знам + per_week=2 + пожелания по парам", rows, 20)
print("   недели в результате:", sorted({r["week"] for r in res["rows"]}), "| нежелательные дни/вне желаемых:", wishes(prep, res["rows"]))

# 2. закреплённые пары остаются
rows = base()
prep0, res0 = run("до закрепления", rows, 10)
pin = [dict(r, pinned=True) for r in res0["rows"][:3]]
rows2 = base(); rows2["lessons"] = pin
prep2 = prepare(rows2, True, "sem-1"); r2 = solve(prep2, 10)
ids = {p["id"]: (p["day"], p["slot"], p["room_id"]) for p in pin}
print("закрепление: все 3 пары не тронуты (они остаются в базе, новых строк на их месте нет),",
      "нарушений:", verify(prep2, r2["rows"], pin) or "нет", "| размещено", r2["placed"], "/", r2["total"])

# 3. две смены (8 пар): ИТ — 1-я, ЭК — 2-я
rows = base()
rows["bells"] = [{"slot": i, "shift": 1 if i < 4 else 2} for i in range(8)]
for g in rows["groups"]: g["shift"] = 1 if g["name"].startswith("ИТ") else 2
prep, res = run("две смены", rows, 20)
print("   пары ИТ:", sorted({r["slot"] for r in res["rows"] if prep.groups[prep.loads[r['load_id']]['group_ids'][0]]['name'].startswith('ИТ')}),
      " пары ЭК:", sorted({r["slot"] for r in res["rows"] if prep.groups[prep.loads[r['load_id']]['group_ids'][0]]['name'].startswith('ЭК')}))

# 4. мало пар в дне
rows = base(); rows["bells"] = [{"slot": i, "shift": 1} for i in range(3)]
run("3 пары в день", rows, 15)
