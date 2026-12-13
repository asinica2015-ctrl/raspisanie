from __future__ import annotations

import logging
import os
import threading
import time
import traceback
from contextlib import asynccontextmanager

from fastapi import FastAPI

from . import db
from .model import prepare, solve_all, verify

log = logging.getLogger("solver")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)  # не писать в лог каждый опрос очереди
POLL = float(os.getenv("POLL_SECONDS", "3"))
stop = threading.Event()
state = {"busy": False, "last_job": None, "last_error": None}


def run_job(job: dict) -> None:
    jid = job["id"]
    sem = job.get("semester_id")
    keep = bool(job.get("keep_pinned", True))
    holder: dict = {}
    done = threading.Event()

    def watcher():
        while not done.wait(2.0):
            try:
                if db.job_status(jid) == "cancel_requested" and holder.get("solver"):
                    holder["solver"].StopSearch()
                    holder["cancelled"] = True
                    return
            except Exception:  # noqa: BLE001
                log.warning("watcher: %s", traceback.format_exc())

    threading.Thread(target=watcher, daemon=True).start()
    try:
        rows = db.fetch_all(sem)
        prep = prepare(rows, keep, sem)
        db.update_job(jid, progress=f"данные загружены: {len(prep.lessons)} занятий, строю модель…")
        res = solve_all(
            prep, time_limit=float(job.get("time_limit", 60)),
            on_progress=lambda msg: db.update_job(jid, progress=msg),
            register_solver=lambda s: holder.__setitem__("solver", s),
        )
        if res.get("error"):
            raise RuntimeError(res["error"])
        pinned = [r for r in rows["lessons"] if r.get("pinned")] if keep else []
        bad = verify(prep, res["rows"], [r for r in pinned if r["load_id"] in prep.loads and r.get("day", -1) >= 0])
        if bad:
            raise RuntimeError("проверка результата не пройдена: " + "; ".join(bad))
        saved = db.replace_lessons(sem, keep, res["rows"])
        summary = {k: res[k] for k in ("status", "placed", "total", "objective", "bound", "seconds") if k in res}
        summary.update(saved=saved, unplaced=res["unplaced"][:50], cancelled=bool(holder.get("cancelled")))
        db.update_job(jid, status="done", result=summary, progress="готово", finished_at=db.now())
        log.info("job %s done: %s", jid, summary)
    except Exception as e:  # noqa: BLE001
        log.error("job %s failed: %s", jid, traceback.format_exc())
        state["last_error"] = str(e)
        try:
            db.update_job(jid, status="failed", error=str(e)[:1000], finished_at=db.now())
        except Exception:  # noqa: BLE001
            pass
    finally:
        done.set()


def worker() -> None:
    log.info("worker started")
    try:
        db.fail_stale_running()
    except Exception:  # noqa: BLE001
        log.warning("stale sweep failed: %s", traceback.format_exc())
    while not stop.is_set():
        try:
            db.sweep()
            job = db.claim_job()
            if job:
                state.update(busy=True, last_job=job["id"])
                run_job(job)
                state["busy"] = False
                continue
        except Exception:  # noqa: BLE001
            state["busy"] = False
            log.error("poll error: %s", traceback.format_exc())
            stop.wait(10)
            continue
        stop.wait(POLL)


@asynccontextmanager
async def lifespan(app: FastAPI):
    t = None
    if db.configured():
        t = threading.Thread(target=worker, daemon=True)
        t.start()
    else:
        log.error("SUPABASE_URL / SUPABASE_SERVICE_KEY не заданы — воркер не запущен")
    yield
    stop.set()


app = FastAPI(title="Raspisanie solver", lifespan=lifespan)


@app.get("/health")
def health():
    return {"ok": True, "worker": db.configured(), **state}
