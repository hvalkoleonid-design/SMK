import { ApiError } from "@/lib/errors";
import type { AssignmentRow, DB, DocumentRow, GradeRow, GroupRow, MaterialRow, SubmissionRow, UserRow } from "@/lib/local/model";

// ---- Типы маршрутов -------------------------------------------------------

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type Auth = "none" | "teacher" | "student" | "student-09" | "student-38";

export interface Ctx {
  db: DB;
  /** Первый числовой параметр пути (например, id в /teacher/groups/:id). */
  id: number;
  /** Все параметры пути строкой (например, тип документа). */
  params: string[];
  query: Record<string, string>;
  body: Record<string, unknown>;
  form: FormData | null;
  profile: UserRow | null;
}

export interface Out {
  data?: unknown;
  status?: number;
  blob?: Blob;
  filename?: string;
}

export interface RouteDef {
  method: Method;
  path: string;
  auth: Auth;
  handler: (ctx: Ctx) => Out | Promise<Out>;
}

export function route(method: Method, path: string, auth: Auth, handler: RouteDef["handler"]): RouteDef {
  return { method, path, auth, handler };
}

// ---- Ответы и ошибки ------------------------------------------------------

export function fail(status: number, code: string, message: string, details?: unknown): never {
  throw new ApiError(status, code, message, details);
}

export const ok = (data: unknown): Out => ({ data });
export const created = (data: unknown): Out => ({ data, status: 201 });
export const noContent = (): Out => ({ status: 204 });

export const nowIso = (): string => new Date().toISOString();

/** Сегодняшняя дата по местному времени браузера (формат ГГГГ-ММ-ДД). */
export function todayIso(): string {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// ---- Работа с таблицами ----------------------------------------------------

export type TableName = Exclude<keyof DB, "seq">;

export function nextId(db: DB, key: string): number {
  db.seq[key] = (db.seq[key] ?? 0) + 1;
  return db.seq[key];
}

/** Добавляет строку в таблицу с новым идентификатором. */
export function insert<T extends { id: number }>(db: DB, table: TableName, list: T[], row: Omit<T, "id">): T {
  const item = { id: nextId(db, table), ...row } as T;
  list.push(item);
  return item;
}

export function find<T extends { id: number }>(list: T[], id: number | null | undefined): T | undefined {
  return id === null || id === undefined ? undefined : list.find((item) => item.id === id);
}

/** Аналог get_or_404 из backend. */
export function orFail<T>(value: T | undefined, label: string, id: number): T {
  if (value === undefined) fail(404, "NOT_FOUND", `${label} не найден(а): id=${id}`);
  return value;
}

// ---- Разбор входных данных ----------------------------------------------

export function textOf(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function numberOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function parseQuery(search: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(search).entries());
}

// ---- Справочные константы ---------------------------------------------------

export const SPECIALTIES = ["09.02.07", "38.02.01"];
export const TASK_KINDS = ["stdio", "unit", "style", "document"];
export const LANGUAGES = ["python", "cpp", "javascript"];
export const DOC_TYPES = ["balance", "invoice", "payment_order", "payroll", "act"];
export const MATERIAL_KINDS = ["lecture", "video", "practice"];
export const ATTENDANCE_STATUSES = ["present", "absent", "late", "excused"];

// ---- Сборка ответов (как в backend/app/schemas) ----------------------------

const byName = (a: { full_name: string }, b: { full_name: string }) => a.full_name.localeCompare(b.full_name, "ru");

export function studentsOfGroup(db: DB, groupId: number): UserRow[] {
  return db.users.filter((u) => u.role === "student" && u.group_id === groupId).sort(byName);
}

export function groupNameOf(db: DB, groupId: number | null): string | null {
  return find(db.groups, groupId)?.name ?? null;
}

export function groupRead(db: DB, group: GroupRow) {
  return {
    id: group.id,
    name: group.name,
    specialty_code: group.specialty_code,
    course: group.course,
    students_count: studentsOfGroup(db, group.id).length,
  };
}

export function groupsList(db: DB, specialty?: string) {
  return db.groups
    .filter((group) => !specialty || group.specialty_code === specialty)
    .sort((a, b) => a.name.localeCompare(b.name, "ru"))
    .map((group) => groupRead(db, group));
}

export function userRead(db: DB, user: UserRow) {
  return {
    id: user.id,
    role: user.role,
    full_name: user.full_name,
    specialty_code: user.specialty_code,
    group_id: user.group_id,
    group_name: groupNameOf(db, user.group_id),
  };
}

export function studentBrief(db: DB, user: UserRow) {
  return { id: user.id, full_name: user.full_name, group_name: groupNameOf(db, user.group_id) };
}

export function assignmentOf(db: DB, materialId: number): AssignmentRow | undefined {
  return db.assignments.find((assignment) => assignment.material_id === materialId);
}

export function materialRead(db: DB, material: MaterialRow) {
  return {
    id: material.id,
    kind: material.kind,
    title: material.title,
    description: material.description,
    specialty_code: material.specialty_code,
    group_id: material.group_id,
    text_content: material.text_content,
    file_name: material.file_name,
    mime_type: material.mime_type,
    video_url: material.video_url,
    is_published: material.is_published,
    has_file: material.file_key !== null,
    assignment_id: assignmentOf(db, material.id)?.id ?? null,
    created_at: material.created_at,
    updated_at: material.updated_at,
  };
}

export function assignmentRead(assignment: AssignmentRow) {
  return {
    id: assignment.id,
    material_id: assignment.material_id,
    specialty_code: assignment.specialty_code,
    task_kind: assignment.task_kind,
    language: assignment.language,
    statement: assignment.statement,
    starter_code: assignment.starter_code,
    document_type: assignment.document_type,
    max_score: assignment.max_score,
    time_limit_ms: assignment.time_limit_ms,
    memory_limit_mb: assignment.memory_limit_mb,
    deadline: assignment.deadline,
    tests: [...assignment.tests].sort((a, b) => a.position - b.position),
  };
}

export function verdictOf(submission: SubmissionRow): string | null {
  const verdict = submission.check_report?.verdict;
  return typeof verdict === "string" ? verdict : null;
}

export function gradeOf(db: DB, assignmentId: number, studentId: number): GradeRow | undefined {
  return db.grades.find((grade) => grade.assignment_id === assignmentId && grade.student_id === studentId);
}

export function gradeRead(grade: GradeRow) {
  return {
    id: grade.id,
    assignment_id: grade.assignment_id,
    student_id: grade.student_id,
    submission_id: grade.submission_id,
    score: grade.score,
    feedback: grade.feedback,
    graded_by: grade.graded_by,
    graded_at: grade.graded_at,
  };
}

/** Попытки студента по заданию, от новой к старой. */
export function submissionsOf(db: DB, assignmentId: number, studentId: number): SubmissionRow[] {
  return db.submissions
    .filter((submission) => submission.assignment_id === assignmentId && submission.student_id === studentId)
    .sort((a, b) => b.attempt_no - a.attempt_no);
}

export function nextAttempt(db: DB, assignmentId: number, studentId: number): number {
  const attempts = submissionsOf(db, assignmentId, studentId);
  return (attempts[0]?.attempt_no ?? 0) + 1;
}

export function submissionView(db: DB, submission: SubmissionRow) {
  const grade = gradeOf(db, submission.assignment_id, submission.student_id);
  return {
    id: submission.id,
    assignment_id: submission.assignment_id,
    attempt_no: submission.attempt_no,
    status: submission.status,
    language: submission.language,
    document_id: submission.document_id,
    submitted_at: submission.submitted_at,
    checked_at: submission.checked_at,
    verdict: verdictOf(submission),
    grade: grade ? grade.score : null,
    feedback: grade?.feedback ?? null,
  };
}

export function documentRead(document: DocumentRow) {
  return {
    id: document.id,
    student_id: document.student_id,
    assignment_id: document.assignment_id,
    doc_type: document.doc_type,
    title: document.title,
    data: document.data,
    last_check: document.last_check,
    last_checked_at: document.last_checked_at,
    is_submitted: document.is_submitted,
    created_at: document.created_at,
    updated_at: document.updated_at,
  };
}

// ---- Видимость для студента --------------------------------------------------

/** Опубликован, своей специальности и (для всей специальности или для своей группы). */
export function isVisibleMaterial(material: MaterialRow, student: UserRow): boolean {
  return (
    material.is_published &&
    material.specialty_code === student.specialty_code &&
    (material.group_id === null || material.group_id === student.group_id)
  );
}

export function visibleMaterials(db: DB, student: UserRow): MaterialRow[] {
  return db.materials.filter((material) => isVisibleMaterial(material, student));
}

export function visibleAssignments(db: DB, student: UserRow): AssignmentRow[] {
  return db.assignments
    .filter((assignment) => {
      const material = find(db.materials, assignment.material_id);
      return (
        assignment.specialty_code === student.specialty_code &&
        material !== undefined &&
        isVisibleMaterial(material, student)
      );
    })
    .sort((a, b) => a.id - b.id);
}

export function visibleAssignment(db: DB, id: number, student: UserRow): AssignmentRow {
  return orFail(
    visibleAssignments(db, student).find((assignment) => assignment.id === id),
    "Задание",
    id,
  );
}

export function ownDocument(db: DB, id: number, student: UserRow): DocumentRow {
  return orFail(
    db.documents.find((document) => document.id === id && document.student_id === student.id),
    "Документ",
    id,
  );
}

export function ensureGroupSpecialty(group: GroupRow, specialty: string): void {
  if (group.specialty_code !== specialty) {
    fail(
      422,
      "SPECIALTY_MISMATCH",
      `Группа «${group.name}» относится к ${group.specialty_code}, а не к ${specialty}`,
    );
  }
}
