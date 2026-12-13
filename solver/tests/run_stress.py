import sys, copy, time
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1]))
from tests.seed import base
from tests.run_seed import run
N = int(sys.argv[1]) if len(sys.argv) > 1 else 12
LIM = int(sys.argv[2]) if len(sys.argv) > 2 else 60
rows = base()
g0, l0, t0, r0 = [copy.deepcopy(rows[k]) for k in ("groups", "loads", "teachers", "rooms")]
for k in range(1, N):
    gm, tm = {}, {}
    for g in g0: gm[g["id"]] = g["id"] + f"-{k}"; rows["groups"].append({**g, "id": gm[g["id"]], "name": f"{g['name']}-{k}"})
    for t in t0: tm[t["id"]] = t["id"] + f"-{k}"; rows["teachers"].append({**t, "id": tm[t["id"]], "name": f"{t['name']}{k}"})
    for r in r0: rows["rooms"].append({**r, "id": r["id"] + f"-{k}", "name": f"{r['name']}-{k}"})
    for l in l0: rows["loads"].append({**l, "id": l["id"] + f"-{k}", "teacher_id": tm[l["teacher_id"]], "group_ids": [gm[g] for g in l["group_ids"]]})
print(len(rows["groups"]), "групп,", len(rows["loads"]), "нагрузок,", len(rows["rooms"]), "аудиторий")
run(f"масштаб x{N}", rows, LIM)
