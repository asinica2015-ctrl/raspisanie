import sys, time, json
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1]))
from tests.seed import base
from app.model import prepare, solve_all as solve, verify

def run(name, rows, limit=20, keep=True):
    prep = prepare(rows, keep, "sem-1")
    t = time.time()
    res = solve(prep, time_limit=limit)
    pinned = [r for r in rows["lessons"] if r.get("pinned")]
    bad = verify(prep, res["rows"], pinned)
    print(f"{name}: {res['status']} placed {res['placed']}/{res['total']}  obj={res.get('objective')} bound={res.get('bound')}  {time.time()-t:.1f}s  violations={bad or 'нет'}")
    for u in res["unplaced"][:2]: print("   ", u)
    return prep, res

if __name__ == "__main__":
    rows = base()
    print({k: len(v) for k, v in rows.items()})
    run("seed", rows)
