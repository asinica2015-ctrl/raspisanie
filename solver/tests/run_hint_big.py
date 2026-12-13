import sys, copy
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1]))
sys.argv = [sys.argv[0], "6", "1"]
from tests.seed import base
from app.model import prepare, solve_all, verify
rows = base()
g0, l0, t0, r0 = [copy.deepcopy(rows[k]) for k in ("groups", "loads", "teachers", "rooms")]
for k in range(1, 6):
    gm, tm = {}, {}
    for g in g0: gm[g["id"]] = g["id"] + f"-{k}"; rows["groups"].append({**g, "id": gm[g["id"]], "name": f"{g['name']}-{k}"})
    for t in t0: tm[t["id"]] = t["id"] + f"-{k}"; rows["teachers"].append({**t, "id": tm[t["id"]], "name": f"{t['name']}{k}"})
    for r in r0: rows["rooms"].append({**r, "id": r["id"] + f"-{k}", "name": f"{r['name']}-{k}"})
    for l in l0: rows["loads"].append({**l, "id": l["id"] + f"-{k}", "teacher_id": tm[l["teacher_id"]], "group_ids": [gm[g] for g in l["group_ids"]]})
p1 = prepare(rows, True, "s"); r1 = solve_all(p1, 25)
print("x6 без подсказки (25 с): размещено", r1["placed"], "/", r1["total"], "obj", round(r1["objective"], 1), "частей:", r1.get("parts"))
rows["lessons"] = [dict(r, semester_id="s") for r in r1["rows"]]
p2 = prepare(rows, True, "s"); r2 = solve_all(p2, 25)
print("x6 с подсказкой  (25 с): размещено", r2["placed"], "/", r2["total"], "obj", round(r2["objective"], 1), "| нарушений:", verify(p2, r2["rows"], []) or "нет")
print("не хуже прежнего:", r2["objective"] <= r1["objective"] + 1e-6)
