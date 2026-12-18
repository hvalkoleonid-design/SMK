/**
 * Таблицы автономного режима. Поля совпадают с ответами серверного backend (см. backend/app/schemas),
 * поэтому интерфейс работает одинаково в обоих режимах.
 */

export interface UserRow {
  id: number;
  role: "teacher" | "student";
  full_name: string;
  specialty_code: string | null;
  group_id: number | null;
}

export interface GroupRow {
  id: number;
  name: string;
  specialty_code: string;
  course: number;
}

export interface TestRow {
  id: number;
  position: number;
  is_hidden: boolean;
  weight: number;
  stdin: string | null;
  expected_output: string | null;
  call_expr: string | null;
  expected_value: string | null;
}

export interface AssignmentRow {
  id: number;
  material_id: number;
  specialty_code: string;
  task_kind: string;
  language: string | null;
  statement: string;
  starter_code: string | null;
  document_type: string | null;
  max_score: number;
  time_limit_ms: number;
  memory_limit_mb: number;
  deadline: string | null;
  tests: TestRow[];
}

export interface MaterialRow {
  id: number;
  kind: string;
  title: string;
  description: string | null;
  specialty_code: string;
  group_id: number | null;
  text_content: string | null;
  file_key: string | null;
  file_name: string | null;
  mime_type: string | null;
  video_url: string | null;
  is_published: boolean;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface SubmissionRow {
  id: number;
  assignment_id: number;
  student_id: number;
  document_id: number | null;
  language: string | null;
  source_code: string | null;
  status: string;
  attempt_no: number;
  check_report: Record<string, unknown> | null;
  submitted_at: string;
  checked_at: string | null;
}

export interface DocumentRow {
  id: number;
  student_id: number;
  assignment_id: number | null;
  doc_type: string;
  title: string;
  data: Record<string, unknown>;
  last_check: Record<string, unknown> | null;
  last_checked_at: string | null;
  is_submitted: boolean;
  created_at: string;
  updated_at: string;
}

export interface GradeRow {
  id: number;
  assignment_id: number;
  student_id: number;
  submission_id: number | null;
  score: number;
  feedback: string | null;
  graded_by: number | null;
  graded_at: string;
}

export interface LessonRow {
  id: number;
  group_id: number;
  lesson_date: string;
  topic: string | null;
}

export interface AttendanceRow {
  id: number;
  lesson_id: number;
  student_id: number;
  status: string;
}

export interface DB {
  seq: Record<string, number>;
  users: UserRow[];
  groups: GroupRow[];
  materials: MaterialRow[];
  assignments: AssignmentRow[];
  submissions: SubmissionRow[];
  documents: DocumentRow[];
  grades: GradeRow[];
  lessons: LessonRow[];
  attendance: AttendanceRow[];
}
