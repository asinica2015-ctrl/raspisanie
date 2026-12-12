import sys
sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parents[1]))
from tests.seed import base
import app.db as db
import app.main as M

log = []
db.fetch_all = lambda sem: base()
db.update_job = lambda jid, **f: log.append(f)
db.job_status = lambda jid: "running"
saved = {}
db.replace_lessons = lambda sem, keep, rows: saved.update(n=len(rows), keep=keep) or len(rows)
M.run_job({"id": "job-1", "semester_id": "sem-1", "keep_pinned": True, "time_limit": 8})
final = log[-1]
print("финальный статус:", final["status"], "| сохранено строк:", saved)
print("итог:", {k: v for k, v in final["result"].items() if k != "unplaced"})
print("неразмещённых в отчёте:", len(final["result"]["unplaced"]), "| ход:", [f.get("progress") for f in log if f.get("progress")][:3])

# сбой записи в базу → задача помечается failed, а не зависает
def boom(*a, **k): raise RuntimeError("db down")
db.replace_lessons = boom
log.clear()
M.run_job({"id": "job-2", "semester_id": "sem-1", "keep_pinned": False, "time_limit": 5})
print("при сбое базы:", log[-1]["status"], "-", log[-1]["error"])
