"""Тестовые данные: разбираем INSERT'ы из миграций проекта (без доступа к базе)."""
import json
import re
from pathlib import Path

MIG = Path(__file__).resolve().parents[2] / "supabase" / "migrations"
SQL = "\n".join(p.read_text(encoding="utf-8") for p in sorted(MIG.glob("*.sql")))


def table(name, cols):
    m = re.search(rf"INSERT INTO {name} \([^)]*\) VALUES(.*?)ON CONFLICT", SQL, re.S)
    out = []
    for line in m.group(1).splitlines():
        if not line.strip().startswith("("):
            continue
        toks = re.findall(r"'((?:[^']|'')*)'|(\btrue\b|\bfalse\b)|(-?\d+)", line)
        vals = []
        for s, b, n in toks:
            vals.append(s if (s != "" or (not b and not n)) and not b and not n else (b == "true" if b else int(n)))
        row = {}
        for c, v in zip(cols, vals):
            if c in ("pref_days", "avoid_days"):
                v = [int(i) for i in str(v).strip("{}").split(",") if i != ""]
            if c == "group_ids":
                v = json.loads(v)
            row[c] = v
        out.append(row)
    return out


def base():
    rows = {
        "groups": table("groups", ["id", "name", "course", "faculty_id", "students", "flow"]),
        "teachers": table("teachers", ["id", "name", "title", "dept", "hours", "pref_days", "avoid_days", "no_gaps", "max_per_day"]),
        "rooms": table("rooms", ["id", "name", "building", "capacity", "type"]),
        "subjects": table("subjects", ["id", "name", "type", "room_need", "per_week"]),
        "loads": table("loads", ["id", "teacher_id", "subject_id", "group_ids", "subgroups"]),
        "bells": [], "lessons": [],
    }
    for g in rows["groups"]:
        g["shift"] = 0
    for t in rows["teachers"]:
        t["pref_slots"], t["avoid_slots"] = [], []
    for l in rows["loads"]:
        l["week_pattern"] = 0
    for r in rows["rooms"]:
        r["reserved_subjects"], r["reserved_depts"] = [], []
    for sj in rows["subjects"]:
        sj["fixed_rooms"] = []
    rows["semesters"] = []
    return rows
