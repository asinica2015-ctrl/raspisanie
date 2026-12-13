"""Доступ к Supabase через REST (PostgREST). Использует service_role ключ — только на сервере!"""
from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Any, Optional

import httpx

URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
# Подходит и новый secret key (sb_secret_...), и старый service_role (JWT)
KEY = os.environ.get("SUPABASE_SERVICE_KEY") or os.environ.get("SUPABASE_SECRET_KEY") or ""
PAGE = 1000


def _headers(extra: Optional[dict] = None) -> dict:
    h = {"apikey": KEY, "Content-Type": "application/json"}
    if not KEY.startswith("sb_"):
        # Старый service_role — JWT, его принято передавать и в Authorization.
        # Новые ключи sb_secret_... — не JWT: только заголовок apikey.
        h["Authorization"] = f"Bearer {KEY}"
    if extra:
        h.update(extra)
    return h


def _client() -> httpx.Client:
    return httpx.Client(base_url=f"{URL}/rest/v1", headers=_headers(), timeout=60)


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def configured() -> bool:
    return bool(URL and KEY)


def fetch_table(c: httpx.Client, table: str, params: Optional[dict] = None) -> list[dict]:
    out: list[dict] = []
    offset = 0
    while True:
        r = c.get(f"/{table}", params={"select": "*", **(params or {})}, headers={"Range": f"{offset}-{offset + PAGE - 1}"})
        r.raise_for_status()
        part = r.json()
        out += part
        if len(part) < PAGE:
            return out
        offset += PAGE


def fetch_all(semester_id: Optional[str]) -> dict[str, list[dict]]:
    with _client() as c:
        rows = {t: fetch_table(c, t) for t in ("groups", "teachers", "rooms", "subjects", "loads", "bells", "semesters")}
        lessons = fetch_table(c, "lessons")
        rows["lessons"] = [l for l in lessons if not l.get("semester_id") or l.get("semester_id") == semester_id]
    return rows


def claim_job() -> Optional[dict]:
    """Атомарно берёт самую старую задачу в очереди."""
    with _client() as c:
        r = c.get("/solver_jobs", params={"select": "*", "status": "eq.queued", "order": "created_at.asc", "limit": 1})
        r.raise_for_status()
        if not r.json():
            return None
        job = r.json()[0]
        u = c.patch(
            "/solver_jobs", params={"id": f"eq.{job['id']}", "status": "eq.queued"},
            json={"status": "running", "started_at": now(), "progress": "запуск…"},
            headers={"Prefer": "return=representation"},
        )
        u.raise_for_status()
        got = u.json()
        return got[0] if got else None  # None — задачу успел взять кто-то другой или её отменили


def update_job(job_id: str, **fields: Any) -> None:
    with _client() as c:
        c.patch("/solver_jobs", params={"id": f"eq.{job_id}"}, json=fields).raise_for_status()


def job_status(job_id: str) -> Optional[str]:
    with _client() as c:
        r = c.get("/solver_jobs", params={"select": "status", "id": f"eq.{job_id}"})
        r.raise_for_status()
        return r.json()[0]["status"] if r.json() else None


def sweep() -> None:
    """Задачи, которые остановили до запуска, помечаем отменёнными; «зависшие» running (после падения сервиса) — ошибкой."""
    with _client() as c:
        c.patch("/solver_jobs", params={"status": "eq.cancel_requested", "started_at": "is.null"},
                json={"status": "cancelled", "finished_at": now()}).raise_for_status()


def fail_stale_running() -> None:
    with _client() as c:
        c.patch("/solver_jobs", params={"status": "in.(running,cancel_requested)"},
                json={"status": "failed", "error": "сервис был перезапущен во время расчёта", "finished_at": now()}).raise_for_status()


def replace_lessons(semester_id: Optional[str], keep_pinned: bool, rows: list[dict]) -> int:
    with _client() as c:
        r = c.post("/rpc/replace_lessons", json={"p_semester": semester_id, "p_keep_pinned": keep_pinned, "p_rows": rows})
        r.raise_for_status()
        return int(r.json())
