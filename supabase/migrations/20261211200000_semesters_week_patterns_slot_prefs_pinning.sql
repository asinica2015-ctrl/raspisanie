CREATE TABLE IF NOT EXISTS semesters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  year text NOT NULL DEFAULT '',
  number int NOT NULL DEFAULT 1,
  start_date date NOT NULL,
  end_date date NOT NULL,
  first_week int NOT NULL DEFAULT 1 CHECK (first_week IN (1,2)),
  is_active boolean NOT NULL DEFAULT false,
  CHECK (end_date >= start_date)
);
CREATE UNIQUE INDEX IF NOT EXISTS semesters_one_active ON semesters (is_active) WHERE is_active;
ALTER TABLE semesters ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON semesters TO anon, authenticated;
DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS "public select" ON semesters';
  EXECUTE 'CREATE POLICY "public select" ON semesters FOR SELECT TO anon, authenticated USING (true)';
  EXECUTE 'DROP POLICY IF EXISTS "public insert" ON semesters';
  EXECUTE 'CREATE POLICY "public insert" ON semesters FOR INSERT TO anon, authenticated WITH CHECK (true)';
  EXECUTE 'DROP POLICY IF EXISTS "public update" ON semesters';
  EXECUTE 'CREATE POLICY "public update" ON semesters FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true)';
  EXECUTE 'DROP POLICY IF EXISTS "public delete" ON semesters';
  EXECUTE 'CREATE POLICY "public delete" ON semesters FOR DELETE TO anon, authenticated USING (true)';
END $$;
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS pref_slots jsonb NOT NULL DEFAULT '[]';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS avoid_slots jsonb NOT NULL DEFAULT '[]';
ALTER TABLE loads ADD COLUMN IF NOT EXISTS week_pattern int NOT NULL DEFAULT 0 CHECK (week_pattern IN (0,1,2));
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS starts_from date;
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS semester_id uuid REFERENCES semesters(id) ON DELETE CASCADE;
INSERT INTO semesters (id, name, year, number, start_date, end_date, first_week, is_active)
VALUES ('00000000-0000-4000-8000-0000000000a1', '1 семестр 2026/2027', '2026/2027', 1, '2026-09-07', '2026-12-19', 1, true)
ON CONFLICT (id) DO NOTHING;
