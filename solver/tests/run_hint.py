import sys, copy
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1]))
from tests.seed import base
from app.model import prepare, solve_all, verify

def to_existing(rows_new, sem="sem-1"):
    return [dict(r, semester_id=sem) for r in rows_new]

# ---- маленький набор
rows = base()
p1 = prepare(rows, True, "sem-1"); r1 = solve_all(p1, 6)
print("1) без подсказки:   placed", r1["placed"], "obj", round(r1["objective"], 2), "первое решение:", r1["first"])
rows2 = base(); rows2["lessons"] = to_existing(r1["rows"])
p2 = prepare(rows2, True, "sem-1"); r2 = solve_all(p2, 6)
print("2) с подсказкой:    placed", r2["placed"], "obj", round(r2["objective"], 2), "первое решение:", r2["first"], "подсказок:", r2["hinted"], "| нарушений:", verify(p2, r2["rows"], []) or "нет")
print("   не хуже прежнего:", r2["objective"] <= r1["objective"] + 1e-6)

# ---- масштаб x6: сначала быстрая (плохая) раскладка по частям, потом улучшение с подсказкой

