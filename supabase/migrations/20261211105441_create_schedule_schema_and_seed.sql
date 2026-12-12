/*
# University schedule generator: schema + reference data

1. New Tables
- `faculties` — university faculties (name, short_name).
- `groups` — student groups (name, course, faculty, student count, flow label).
- `teachers` — teaching staff with scheduling preferences: preferred days
  (`pref_days int[]`), days to avoid (`avoid_days int[]`), "no gaps" flag
  (`no_gaps`), max pairs per day (`max_per_day`) and workload hours.
- `rooms` — classrooms (name, building, capacity, type).
- `subjects` — courses (name, lesson type lec/pr/lab/sem, required room type, per week).
- `loads` — teaching assignments linking a teacher, a subject and a list of
  group ids (`group_ids jsonb`), with optional split into 2 subgroups.
- `lessons` — placed schedule entries (load, subgroup, day 0-5, slot 0-6,
  room, week marker).

2. Security
- RLS enabled on every table.
- This is a single-tenant app with no sign-in, so all policies target
  `anon, authenticated` and intentionally allow full CRUD on shared data.
- Explicit grants for `anon` + `authenticated` on all tables.

3. Seed data
- Default Belarusian-style university dataset (2 faculties, 6 groups,
  10 teachers, 15 rooms, 9 subjects, 18 teaching loads) inserted with
  explicit stable UUIDs and `on conflict do nothing` so re-runs are safe.
*/

CREATE TABLE IF NOT EXISTS faculties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  short_name text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  course int NOT NULL DEFAULT 1,
  faculty_id uuid REFERENCES faculties(id) ON DELETE CASCADE,
  students int NOT NULL DEFAULT 20,
  flow text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS teachers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  title text NOT NULL DEFAULT '',
  dept text NOT NULL DEFAULT '',
  hours int NOT NULL DEFAULT 540,
  pref_days int[] NOT NULL DEFAULT '{}',
  avoid_days int[] NOT NULL DEFAULT '{}',
  no_gaps boolean NOT NULL DEFAULT false,
  max_per_day int NOT NULL DEFAULT 4
);

CREATE TABLE IF NOT EXISTS rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  building text NOT NULL DEFAULT '',
  capacity int NOT NULL DEFAULT 30,
  type text NOT NULL DEFAULT 'Обычная'
);

CREATE TABLE IF NOT EXISTS subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  type text NOT NULL DEFAULT 'pr',
  room_need text NOT NULL DEFAULT '',
  per_week int NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS loads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  group_ids jsonb NOT NULL DEFAULT '[]',
  subgroups int NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  load_id uuid NOT NULL REFERENCES loads(id) ON DELETE CASCADE,
  subgroup int NOT NULL DEFAULT 0,
  day int NOT NULL DEFAULT 0,
  slot int NOT NULL DEFAULT 0,
  room_id uuid REFERENCES rooms(id) ON DELETE SET NULL,
  week int NOT NULL DEFAULT 0
);

ALTER TABLE faculties ENABLE ROW LEVEL SECURITY;
ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE loads ENABLE ROW LEVEL SECURITY;
ALTER TABLE lessons ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE
ON faculties, groups, teachers, rooms, subjects, loads, lessons
TO anon, authenticated;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['faculties','groups','teachers','rooms','subjects','loads','lessons'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "public select" ON %I', t);
    EXECUTE format('CREATE POLICY "public select" ON %I FOR SELECT TO anon, authenticated USING (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "public insert" ON %I', t);
    EXECUTE format('CREATE POLICY "public insert" ON %I FOR INSERT TO anon, authenticated WITH CHECK (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "public update" ON %I', t);
    EXECUTE format('CREATE POLICY "public update" ON %I FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "public delete" ON %I', t);
    EXECUTE format('CREATE POLICY "public delete" ON %I FOR DELETE TO anon, authenticated USING (true)', t);
  END LOOP;
END $$;

INSERT INTO faculties (id, name, short_name) VALUES
  ('00000000-0000-4000-8000-000000000001', 'Факультет информационных технологий', 'ФИТ'),
  ('00000000-0000-4000-8000-000000000002', 'Экономический факультет', 'ЭФ')
ON CONFLICT (id) DO NOTHING;

INSERT INTO groups (id, name, course, faculty_id, students, flow) VALUES
  ('00000000-0000-4000-8000-000000000011', 'ИТ-11', 1, '00000000-0000-4000-8000-000000000001', 24, 'A'),
  ('00000000-0000-4000-8000-000000000012', 'ИТ-12', 1, '00000000-0000-4000-8000-000000000001', 22, 'A'),
  ('00000000-0000-4000-8000-000000000013', 'ИТ-21', 2, '00000000-0000-4000-8000-000000000001', 20, 'B'),
  ('00000000-0000-4000-8000-000000000014', 'ЭК-11', 1, '00000000-0000-4000-8000-000000000002', 28, 'C'),
  ('00000000-0000-4000-8000-000000000015', 'ЭК-12', 1, '00000000-0000-4000-8000-000000000002', 26, 'C'),
  ('00000000-0000-4000-8000-000000000016', 'ЭК-31', 3, '00000000-0000-4000-8000-000000000002', 18, 'D')
ON CONFLICT (id) DO NOTHING;

INSERT INTO teachers (id, name, title, dept, hours, pref_days, avoid_days, no_gaps, max_per_day) VALUES
  ('00000000-0000-4000-8000-000000000021', 'Иванов А.П.', 'д.т.н., профессор', 'ПМ', 360, '{0,1,2}', '{5}', true, 3),
  ('00000000-0000-4000-8000-000000000022', 'Петрова Н.С.', 'к.ф.-м.н., доцент', 'ВМ', 540, '{}', '{0}', false, 4),
  ('00000000-0000-4000-8000-000000000023', 'Сидоров В.Н.', 'к.т.н., доцент', 'ПМ', 540, '{1,3}', '{}', true, 3),
  ('00000000-0000-4000-8000-000000000024', 'Ковалёва О.И.', 'ст. преподаватель', 'ИЯ', 720, '{}', '{2,5}', false, 4),
  ('00000000-0000-4000-8000-000000000025', 'Лукашевич Д.А.', 'к.э.н., доцент', 'ЭТ', 540, '{2,3,4}', '{0}', true, 3),
  ('00000000-0000-4000-8000-000000000026', 'Мельник Т.В.', 'ассистент', 'ПМ', 720, '{}', '{1}', false, 5),
  ('00000000-0000-4000-8000-000000000027', 'Новик С.Г.', 'д.э.н., профессор', 'ЭТ', 360, '{3,4}', '{0,5}', true, 2),
  ('00000000-0000-4000-8000-000000000028', 'Гончар Е.М.', 'к.ф.н., доцент', 'ФИЛ', 540, '{0,1}', '{}', false, 4),
  ('00000000-0000-4000-8000-000000000029', 'Рудь И.К.', 'ст. преподаватель', 'ВМ', 720, '{}', '{4}', false, 4),
  ('00000000-0000-4000-8000-000000000030', 'Шевченко Л.Р.', 'к.т.н., доцент', 'ПМ', 540, '{0,2,4}', '{1}', true, 3)
ON CONFLICT (id) DO NOTHING;

INSERT INTO rooms (id, name, building, capacity, type) VALUES
  ('00000000-0000-4000-8000-000000000041', '1-101', 'Корпус 1', 120, 'Лекционная'),
  ('00000000-0000-4000-8000-000000000042', '1-102', 'Корпус 1', 120, 'Лекционная'),
  ('00000000-0000-4000-8000-000000000043', '1-103', 'Корпус 1', 16, 'Компьютерный класс'),
  ('00000000-0000-4000-8000-000000000044', '1-104', 'Корпус 1', 16, 'Компьютерный класс'),
  ('00000000-0000-4000-8000-000000000045', '1-105', 'Корпус 1', 16, 'Компьютерный класс'),
  ('00000000-0000-4000-8000-000000000046', '1-106', 'Корпус 1', 14, 'Лаборатория'),
  ('00000000-0000-4000-8000-000000000047', '1-107', 'Корпус 1', 14, 'Лаборатория'),
  ('00000000-0000-4000-8000-000000000048', '1-108', 'Корпус 1', 30, 'Обычная'),
  ('00000000-0000-4000-8000-000000000049', '2-109', 'Корпус 2', 30, 'Обычная'),
  ('00000000-0000-4000-8000-00000000004a', '2-110', 'Корпус 2', 30, 'Обычная'),
  ('00000000-0000-4000-8000-00000000004b', '2-111', 'Корпус 2', 30, 'Обычная'),
  ('00000000-0000-4000-8000-00000000004c', '2-112', 'Корпус 2', 30, 'Обычная'),
  ('00000000-0000-4000-8000-00000000004d', '2-113', 'Корпус 2', 30, 'Обычная'),
  ('00000000-0000-4000-8000-00000000004e', '2-114', 'Корпус 2', 30, 'Обычная'),
  ('00000000-0000-4000-8000-00000000004f', '2-115', 'Корпус 2', 30, 'Обычная')
ON CONFLICT (id) DO NOTHING;

INSERT INTO subjects (id, name, type, room_need, per_week) VALUES
  ('00000000-0000-4000-8000-000000000061', 'Высшая математика', 'lec', 'Лекционная', 1),
  ('00000000-0000-4000-8000-000000000062', 'Высшая математика', 'pr', '', 1),
  ('00000000-0000-4000-8000-000000000063', 'Программирование', 'lec', 'Лекционная', 1),
  ('00000000-0000-4000-8000-000000000064', 'Программирование', 'lab', 'Компьютерный класс', 1),
  ('00000000-0000-4000-8000-000000000065', 'Иностранный язык', 'pr', '', 1),
  ('00000000-0000-4000-8000-000000000066', 'Экономическая теория', 'lec', 'Лекционная', 1),
  ('00000000-0000-4000-8000-000000000067', 'Экономическая теория', 'pr', '', 1),
  ('00000000-0000-4000-8000-000000000068', 'Философия', 'lec', 'Лекционная', 1),
  ('00000000-0000-4000-8000-000000000069', 'Базы данных', 'lab', 'Лаборатория', 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO loads (id, teacher_id, subject_id, group_ids, subgroups) VALUES
  ('00000000-0000-4000-8000-000000000071', '00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000061', '["00000000-0000-4000-8000-000000000011","00000000-0000-4000-8000-000000000012","00000000-0000-4000-8000-000000000013"]', 0),
  ('00000000-0000-4000-8000-000000000072', '00000000-0000-4000-8000-000000000029', '00000000-0000-4000-8000-000000000062', '["00000000-0000-4000-8000-000000000011"]', 0),
  ('00000000-0000-4000-8000-000000000073', '00000000-0000-4000-8000-000000000029', '00000000-0000-4000-8000-000000000062', '["00000000-0000-4000-8000-000000000012"]', 0),
  ('00000000-0000-4000-8000-000000000074', '00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000062', '["00000000-0000-4000-8000-000000000013"]', 0),
  ('00000000-0000-4000-8000-000000000075', '00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000063', '["00000000-0000-4000-8000-000000000011","00000000-0000-4000-8000-000000000012"]', 0),
  ('00000000-0000-4000-8000-000000000076', '00000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000064', '["00000000-0000-4000-8000-000000000011"]', 2),
  ('00000000-0000-4000-8000-000000000077', '00000000-0000-4000-8000-000000000026', '00000000-0000-4000-8000-000000000064', '["00000000-0000-4000-8000-000000000012"]', 2),
  ('00000000-0000-4000-8000-000000000078', '00000000-0000-4000-8000-000000000030', '00000000-0000-4000-8000-000000000064', '["00000000-0000-4000-8000-000000000013"]', 2),
  ('00000000-0000-4000-8000-000000000079', '00000000-0000-4000-8000-000000000024', '00000000-0000-4000-8000-000000000065', '["00000000-0000-4000-8000-000000000011"]', 2),
  ('00000000-0000-4000-8000-00000000007a', '00000000-0000-4000-8000-000000000024', '00000000-0000-4000-8000-000000000065', '["00000000-0000-4000-8000-000000000014"]', 0),
  ('00000000-0000-4000-8000-00000000007b', '00000000-0000-4000-8000-000000000024', '00000000-0000-4000-8000-000000000065', '["00000000-0000-4000-8000-000000000015"]', 0),
  ('00000000-0000-4000-8000-00000000007c', '00000000-0000-4000-8000-000000000025', '00000000-0000-4000-8000-000000000066', '["00000000-0000-4000-8000-000000000014","00000000-0000-4000-8000-000000000015","00000000-0000-4000-8000-000000000016"]', 0),
  ('00000000-0000-4000-8000-00000000007d', '00000000-0000-4000-8000-000000000027', '00000000-0000-4000-8000-000000000067', '["00000000-0000-4000-8000-000000000014"]', 0),
  ('00000000-0000-4000-8000-00000000007e', '00000000-0000-4000-8000-000000000027', '00000000-0000-4000-8000-000000000067', '["00000000-0000-4000-8000-000000000015"]', 0),
  ('00000000-0000-4000-8000-00000000007f', '00000000-0000-4000-8000-000000000025', '00000000-0000-4000-8000-000000000067', '["00000000-0000-4000-8000-000000000016"]', 0),
  ('00000000-0000-4000-8000-000000000080', '00000000-0000-4000-8000-000000000028', '00000000-0000-4000-8000-000000000068', '["00000000-0000-4000-8000-000000000011","00000000-0000-4000-8000-000000000012","00000000-0000-4000-8000-000000000013","00000000-0000-4000-8000-000000000014","00000000-0000-4000-8000-000000000015","00000000-0000-4000-8000-000000000016"]', 0),
  ('00000000-0000-4000-8000-000000000081', '00000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000069', '["00000000-0000-4000-8000-000000000013"]', 2),
  ('00000000-0000-4000-8000-000000000082', '00000000-0000-4000-8000-000000000026', '00000000-0000-4000-8000-000000000063', '["00000000-0000-4000-8000-000000000013"]', 0)
ON CONFLICT (id) DO NOTHING;
