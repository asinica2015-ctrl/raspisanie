export interface Faculty {
  id: string;
  name: string;
  short_name: string;
}

export interface Group {
  id: string;
  name: string;
  course: number;
  faculty_id: string;
  students: number;
  shift: number;
  flow: string;
}

export interface Teacher {
  id: string;
  name: string;
  title: string;
  dept: string;
  hours: number;
  pref_days: number[];
  avoid_days: number[];
  no_gaps: boolean;
  max_per_day: number;
  pref_slots: string[];
  avoid_slots: string[];
}

export interface Room {
  id: string;
  name: string;
  building: string;
  capacity: number;
  type: string;
}

export interface Subject {
  id: string;
  name: string;
  type: string;
  room_need: string;
  per_week: number;
}

export interface Load {
  id: string;
  teacher_id: string;
  subject_id: string;
  group_ids: string[];
  subgroups: number;
  week_pattern: number;
}

export interface Lesson {
  id: string;
  load_id: string;
  subgroup: number;
  day: number;
  slot: number;
  room_id: string | null;
  week: number;
  pinned: boolean;
  starts_from: string | null;
  semester_id: string | null;
}

export interface Semester {
  id: string;
  name: string;
  year: string;
  number: number;
  start_date: string;
  end_date: string;
  first_week: number;
  is_active: boolean;
}

export interface Bell {
  id: string;
  slot: number;
  h1_start: string;
  h1_end: string;
  h2_start: string;
  h2_end: string;
  shift: number;
}

export interface Dataset {
  semesters: Semester[];
  bells: Bell[];
  faculties: Faculty[];
  groups: Group[];
  teachers: Teacher[];
  rooms: Room[];
  subjects: Subject[];
  loads: Load[];
}

export type TableKey =
  | 'faculties'
  | 'groups'
  | 'teachers'
  | 'rooms'
  | 'subjects'
  | 'loads'
  | 'semesters'
  | 'bells';
