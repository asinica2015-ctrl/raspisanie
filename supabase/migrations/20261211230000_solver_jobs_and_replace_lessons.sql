CREATE TABLE IF NOT EXISTS solver_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  semester_id uuid REFERENCES semesters(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','running','done','failed','cancel_requested','cancelled')),
  time_limit int NOT NULL DEFAULT 60 CHECK (time_limit BETWEEN 5 AND 1800),
  keep_pinned boolean NOT NULL DEFAULT true,
  progress text NOT NULL DEFAULT '',
  result jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);
ALTER TABLE solver_jobs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON solver_jobs TO anon, authenticated;
DROP POLICY IF EXISTS "jobs select" ON solver_jobs;
CREATE POLICY "jobs select" ON solver_jobs FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "jobs insert" ON solver_jobs;
CREATE POLICY "jobs insert" ON solver_jobs FOR INSERT TO anon, authenticated WITH CHECK (status = 'queued');
-- Клиент может только попросить остановить задачу; всё остальное обновляет сервис (service_role)
DROP POLICY IF EXISTS "jobs cancel" ON solver_jobs;
CREATE POLICY "jobs cancel" ON solver_jobs FOR UPDATE TO anon, authenticated
  USING (status IN ('queued','running')) WITH CHECK (status = 'cancel_requested');

-- Атомарная замена расписания: вызывается только сервисом (service_role)
CREATE OR REPLACE FUNCTION public.replace_lessons(p_semester uuid, p_keep_pinned boolean, p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE n integer;
BEGIN
  DELETE FROM lessons
   WHERE (semester_id = p_semester OR semester_id IS NULL)
     AND (NOT p_keep_pinned OR NOT pinned);
  INSERT INTO lessons (id, load_id, subgroup, day, slot, room_id, week, pinned, starts_from, semester_id)
  SELECT r.id, r.load_id, r.subgroup, r.day, r.slot, r.room_id, r.week, r.pinned, r.starts_from, r.semester_id
    FROM jsonb_populate_recordset(NULL::lessons, p_rows) AS r;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.replace_lessons(uuid, boolean, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_lessons(uuid, boolean, jsonb) TO service_role;
