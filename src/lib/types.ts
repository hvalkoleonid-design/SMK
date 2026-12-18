import type { Specialty } from "@/lib/profile";

export type MaterialKind = "lecture" | "video" | "practice";
export type TaskKind = "stdio" | "unit" | "style" | "document";
export type CodeLanguage = "python" | "cpp" | "javascript";
export type DocType = "balance" | "invoice" | "payment_order" | "payroll" | "act";
export type AttendanceStatus = "present" | "absent" | "late" | "excused";
export type SubmissionStatus = "pending" | "checked" | "graded";

export interface Group {
  id: number;
  name: string;
  specialty_code: Specialty;
  course: number;
  students_count: number;
}

export interface Student {
  id: number;
  full_name: string;
  specialty_code: Specialty | null;
  group_id: number | null;
  group_name: string | null;
}

export interface Profile {
  id: number;
  role: "teacher" | "student";
  full_name: string;
  specialty_code: Specialty | null;
  group_id: number | null;
  group_name: string | null;
}

export interface Material {
  id: number;
  kind: MaterialKind;
  title: string;
  description: string | null;
  specialty_code: Specialty;
  group_id: number | null;
  text_content: string | null;
  file_name: string | null;
  mime_type: string | null;
  video_url: string | null;
  is_published: boolean;
  has_file: boolean;
  assignment_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface TestCase {
  id: number;
  position: number;
  is_hidden: boolean;
  weight: number;
  stdin: string | null;
  expected_output: string | null;
  call_expr: string | null;
  expected_value: string | null;
}

export interface Assignment {
  id: number;
  material_id: number;
  specialty_code: Specialty;
  task_kind: TaskKind;
  language: CodeLanguage | null;
  statement: string;
  starter_code: string | null;
  document_type: DocType | null;
  max_score: number;
  time_limit_ms: number;
  memory_limit_mb: number;
  deadline: string | null;
  tests: TestCase[];
}

export interface SubmissionItem {
  id: number;
  attempt_no: number;
  status: SubmissionStatus;
  language: CodeLanguage | null;
  submitted_at: string;
  checked_at: string | null;
  student: { id: number; full_name: string; group_name: string | null };
  has_document: boolean;
  verdict: string | null;
  grade: number | null;
}

export interface Grade {
  id: number;
  assignment_id: number;
  student_id: number;
  submission_id: number | null;
  score: number;
  feedback: string | null;
  graded_by: number | null;
  graded_at: string;
}

export interface CheckTest {
  id: number;
  position: number;
  passed: boolean;
  hidden: boolean;
  verdict: string;
  time_ms: number | null;
  input?: string | null;
  expected?: string | null;
  actual?: string | null;
  error?: string | null;
}

export interface StyleIssue {
  line: number;
  col: number;
  code: string;
  message: string;
}

export interface CheckReport {
  verdict: string;
  summary: { passed: number; total: number };
  score_preview: number | null;
  tests: CheckTest[];
  style: StyleIssue[];
  policy: { ok: boolean; violations: { line: number | null; rule: string; message: string }[] };
  compile_error: string | null;
  checked_at: string;
}

export interface DocumentInfo {
  id: number;
  doc_type: DocType;
  title: string;
  data: Record<string, unknown>;
  last_check: Record<string, unknown> | null;
  is_submitted: boolean;
}

export interface SubmissionDetail {
  id: number;
  assignment_id: number;
  assignment_title: string;
  student: { id: number; full_name: string; group_name: string | null };
  attempt_no: number;
  status: SubmissionStatus;
  language: CodeLanguage | null;
  source_code: string | null;
  document: DocumentInfo | null;
  check_report: CheckReport | null;
  submitted_at: string;
  checked_at: string | null;
  grade: Grade | null;
  attempts: { id: number; attempt_no: number; status: SubmissionStatus; submitted_at: string; verdict: string | null }[];
}

export interface Lesson {
  id: number;
  group_id: number;
  lesson_date: string;
  topic: string | null;
}

export interface AttendanceRow {
  student_id: number;
  full_name: string;
  status: AttendanceStatus | null;
}

export interface AttendanceSheet {
  lesson: Lesson;
  rows: AttendanceRow[];
}

export interface JournalData {
  group: { id: number; name: string; specialty_code: Specialty; course: number };
  assignments: { id: number; material_id: number; title: string; task_kind: TaskKind; max_score: number; deadline: string | null }[];
  students: {
    id: number;
    full_name: string;
    grades: { assignment_id: number; score: number | null; status: "graded" | "submitted" | "none"; submission_id: number | null }[];
    attended: number;
    total_lessons: number;
    attendance_percent: number | null;
  }[];
}

export interface DocIssue {
  field: string;
  code: string;
  severity: "error" | "warning";
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors_count: number;
  warnings_count: number;
  issues: DocIssue[];
}

export interface TemplateColumn {
  key: string;
  label: string;
  type: string;
}

export interface TemplateField {
  key: string;
  label: string;
  type: string;
  required: boolean;
  hint: string | null;
  columns: TemplateColumn[];
}

export interface TemplateSection {
  title: string;
  fields: TemplateField[];
}

export interface DocTemplate {
  doc_type: DocType;
  title: string;
  description: string;
  sections: TemplateSection[];
}

export interface StudentDocument {
  id: number;
  student_id: number;
  assignment_id: number | null;
  doc_type: DocType;
  title: string;
  data: Record<string, unknown>;
  last_check: { valid?: boolean; issues?: DocIssue[]; checked_at?: string } | null;
  last_checked_at: string | null;
  is_submitted: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudentTestView {
  id: number;
  position: number;
  stdin: string | null;
  expected_output: string | null;
  call_expr: string | null;
  expected_value: string | null;
  weight: number;
}

export interface MyStatus {
  status: "none" | "submitted" | "graded";
  attempts: number;
  last_verdict: string | null;
  score: number | null;
  feedback: string | null;
}

export interface StudentAssignment {
  id: number;
  material_id: number;
  material_title: string;
  specialty_code: Specialty;
  task_kind: TaskKind;
  language: CodeLanguage | null;
  statement: string;
  starter_code: string | null;
  document_type: DocType | null;
  max_score: number;
  time_limit_ms: number;
  memory_limit_mb: number;
  deadline: string | null;
  visible_tests: StudentTestView[];
  hidden_tests_count: number;
  my_status: MyStatus;
}

export interface SubmissionView {
  id: number;
  assignment_id: number;
  attempt_no: number;
  status: SubmissionStatus;
  language: CodeLanguage | null;
  document_id: number | null;
  submitted_at: string;
  checked_at: string | null;
  verdict: string | null;
  grade: number | null;
  feedback: string | null;
}

export interface StudentSubmissionDetail extends SubmissionView {
  source_code: string | null;
  check_report: CheckReport | null;
}

export interface RunResult {
  status: string;
  stdout: string;
  stderr: string;
  compile_output: string | null;
  violations: { line: number | null; rule: string; message: string }[];
  time_ms: number | null;
}

export interface GradeItem {
  assignment_id: number;
  assignment_title: string;
  max_score: number;
  status: "graded" | "submitted" | "none";
  score: number | null;
  feedback: string | null;
  graded_at: string | null;
}

export interface AttendanceEntry {
  lesson_id: number;
  lesson_date: string;
  topic: string | null;
  status: AttendanceStatus | null;
}

export interface MyAttendance {
  items: AttendanceEntry[];
  attended: number;
  total_lessons: number;
  attendance_percent: number | null;
}

export interface ImportResult {
  created: number;
  errors: { line: number; message: string }[];
}
