CREATE TABLE IF NOT EXISTS bells (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot int NOT NULL UNIQUE CHECK (slot BETWEEN 0 AND 9),
  h1_start text NOT NULL,
  h1_end text NOT NULL,
  h2_start text NOT NULL,
  h2_end text NOT NULL
);
ALTER TABLE bells ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON bells TO anon, authenticated;
DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS "public select" ON bells';
  EXECUTE 'CREATE POLICY "public select" ON bells FOR SELECT TO anon, authenticated USING (true)';
  EXECUTE 'DROP POLICY IF EXISTS "public insert" ON bells';
  EXECUTE 'CREATE POLICY "public insert" ON bells FOR INSERT TO anon, authenticated WITH CHECK (true)';
  EXECUTE 'DROP POLICY IF EXISTS "public update" ON bells';
  EXECUTE 'CREATE POLICY "public update" ON bells FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true)';
  EXECUTE 'DROP POLICY IF EXISTS "public delete" ON bells';
  EXECUTE 'CREATE POLICY "public delete" ON bells FOR DELETE TO anon, authenticated USING (true)';
END $$;
INSERT INTO bells (slot, h1_start, h1_end, h2_start, h2_end) VALUES
  (0, '08:00', '08:45', '08:50', '09:35'),
  (1, '09:45', '10:30', '10:35', '11:20'),
  (2, '11:40', '12:25', '12:30', '13:15'),
  (3, '14:00', '14:45', '14:50', '15:35'),
  (4, '15:45', '16:30', '16:35', '17:20'),
  (5, '17:30', '18:15', '18:20', '19:05'),
  (6, '19:15', '20:00', '20:05', '20:50')
ON CONFLICT (slot) DO NOTHING;
