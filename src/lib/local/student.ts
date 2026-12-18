import {
  LANGUAGES,
  DOC_TYPES,
  asObject,
  created,
  documentRead,
  fail,
  find,
  gradeOf,
  insert,
  materialRead,
  nextAttempt,
  nowIso,
  noContent,
  numberOf,
  ok,
  orFail,
  ownDocument,
  route,
  submissionView,
  submissionsOf,
  textOf,
  verdictOf,
  visibleAssignment,
  visibleAssignments,
  visibleMaterials,
  type Ctx,
  type RouteDef,
} from "@/lib/local/common";
import type { AssignmentRow, DB, DocumentRow, MaterialRow, SubmissionRow, UserRow } from "@/lib/local/model";
import { loadFile } from "@/lib/local/store";
import { ensureRunnable } from "@/lib/local/rules";
import { runCheck, specOf } from "@/lib/local/runner";
import { validateDocument } from "@/lib/local/validation";

function me(ctx: Ctx): UserRow {
  if (!ctx.profile) fail(401, "PROFILE_REQUIRED", "Выберите профиль: передайте заголовок X-Profile-Id");
  return ctx.profile;
}

const createdDesc = (a: MaterialRow, b: MaterialRow) => b.created_at.localeCompare(a.created_at) || b.id - a.id;

function myStatus(db: DB, assignment: AssignmentRow, student: UserRow) {
  const grade = gradeOf(db, assignment.id, student.id);
  const attempts = submissionsOf(db, assignment.id, student.id);
  return {
    status: grade ? "graded" : attempts.length > 0 ? "submitted" : "none",
    attempts: attempts.length,
    last_verdict: attempts[0] ? verdictOf(attempts[0]) : null,
    score: grade ? grade.score : null,
    feedback: grade?.feedback ?? null,
  };
}

function studentAssignmentView(db: DB, assignment: AssignmentRow, student: UserRow) {
  const material = orFail(find(db.materials, assignment.material_id), "Материал", assignment.material_id);
  const tests = [...assignment.tests].sort((a, b) => a.position - b.position);
  return {
    id: assignment.id,
    material_id: assignment.material_id,
    material_title: material.title,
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
    visible_tests: tests
      .filter((test) => !test.is_hidden)
      .map((test) => ({
        id: test.id,
        position: test.position,
        stdin: test.stdin,
        expected_output: test.expected_output,
        call_expr: test.call_expr,
        expected_value: test.expected_value,
        weight: test.weight,
      })),
    hidden_tests_count: tests.filter((test) => test.is_hidden).length,
    my_status: myStatus(db, assignment, student),
  };
}

/** Код и язык из тела запроса с проверкой. */
function codeInput(body: Record<string, unknown>): { language: string; source: string } {
  const language = textOf(body.language) ?? "";
  if (!LANGUAGES.includes(language)) fail(422, "VALIDATION_ERROR", "Неизвестный язык программирования");
  const source = textOf(body.source_code) ?? "";
  if (!source.trim()) fail(422, "VALIDATION_ERROR", "Введите код решения");
  return { language, source };
}

/** Отправка документа на проверку (повтор submit_document из backend). */
function submitDocument(db: DB, document: DocumentRow, assignment: AssignmentRow, student: UserRow): SubmissionRow {
  if (assignment.task_kind !== "document" || assignment.document_type !== document.doc_type) {
    fail(422, "DOCUMENT_TYPE_MISMATCH", "Тип документа не совпадает с типом задания");
  }
  const result = validateDocument(document.doc_type, document.data);
  const now = nowIso();
  document.last_check = { ...result, checked_at: now };
  document.last_checked_at = now;
  document.assignment_id = assignment.id;
  document.is_submitted = true;
  document.updated_at = now;

  if (!result.valid) {
    // Ошибки сохраняем в отчёте документа (как в backend), а отправку отклоняем с перечнем ошибок.
    fail(
      422,
      "DOCUMENT_INVALID",
      `Документ содержит ошибки: ${result.errors_count}. Исправьте их перед отправкой`,
      result.issues.filter((issue) => issue.severity === "error"),
    );
  }

  return insert(db, "submissions", db.submissions, {
    assignment_id: assignment.id,
    student_id: student.id,
    document_id: document.id,
    language: null,
    source_code: null,
    status: "checked",
    attempt_no: nextAttempt(db, assignment.id, student.id),
    check_report: { verdict: "accepted", validation: result },
    submitted_at: now,
    checked_at: now,
  });
}

export const studentRoutes: RouteDef[] = [
  // Материалы
  route("GET", "/student/materials", "student", (ctx) => {
    const student = me(ctx);
    let list = visibleMaterials(ctx.db, student);
    if (ctx.query.kind) list = list.filter((material) => material.kind === ctx.query.kind);
    return ok(list.sort(createdDesc).map((material) => materialRead(ctx.db, material)));
  }),
  route("GET", "/student/materials/:id", "student", (ctx) => {
    const material = visibleMaterials(ctx.db, me(ctx)).find((item) => item.id === ctx.id);
    return ok(materialRead(ctx.db, orFail(material, "Материал", ctx.id)));
  }),
  route("GET", "/student/materials/:id/file", "student", async (ctx) => {
    const material = visibleMaterials(ctx.db, me(ctx)).find((item) => item.id === ctx.id);
    const found = orFail(material, "Материал", ctx.id);
    if (!found.file_key) fail(404, "NOT_FOUND", "У материала нет прикреплённого файла");
    const blob = await loadFile(found.file_key);
    if (!blob) fail(404, "NOT_FOUND", "Файл не найден на диске");
    return { blob, filename: found.file_name ?? "material.pdf" };
  }),

  // Задания
  route("GET", "/student/assignments/:id", "student", (ctx) => {
    const student = me(ctx);
    return ok(studentAssignmentView(ctx.db, visibleAssignment(ctx.db, ctx.id, student), student));
  }),
  route("POST", "/student/assignments/:id/check", "student", async (ctx) => {
    const student = me(ctx);
    const assignment = visibleAssignment(ctx.db, ctx.id, student);
    const { language, source } = codeInput(ctx.body);
    ensureRunnable(assignment, language);
    return ok(await runCheck(specOf(assignment), language, source, false));
  }),
  route("POST", "/student/assignments/:id/submit", "student", async (ctx) => {
    const student = me(ctx);
    const { db, body } = ctx;
    const assignment = visibleAssignment(db, ctx.id, student);

    if (assignment.specialty_code === "09.02.07") {
      const { language, source } = codeInput(body);
      ensureRunnable(assignment, language);
      const report = await runCheck(specOf(assignment), language, source, false);
      const now = nowIso();
      const submission = insert(db, "submissions", db.submissions, {
        assignment_id: assignment.id,
        student_id: student.id,
        document_id: null,
        language,
        source_code: source,
        status: "checked",
        attempt_no: nextAttempt(db, assignment.id, student.id),
        check_report: report as unknown as Record<string, unknown>,
        submitted_at: now,
        checked_at: now,
      });
      return created(submissionView(db, submission));
    }

    const documentId = numberOf(body.document_id);
    if (documentId === null) {
      fail(422, "VALIDATION_ERROR", "Укажите document_id: документ нужно создать в конструкторе");
    }
    const document = ownDocument(db, documentId, student);
    const submission = submitDocument(db, document, assignment, student);
    return created(submissionView(db, submission));
  }),
  route("GET", "/student/assignments/:id/submissions", "student", (ctx) => {
    const student = me(ctx);
    const assignment = visibleAssignment(ctx.db, ctx.id, student);
    return ok(submissionsOf(ctx.db, assignment.id, student.id).map((item) => submissionView(ctx.db, item)));
  }),
  route("GET", "/student/submissions/:id", "student", (ctx) => {
    const student = me(ctx);
    const submission = ctx.db.submissions.find((item) => item.id === ctx.id && item.student_id === student.id);
    const found = orFail(submission, "Работа", ctx.id);
    return ok({
      ...submissionView(ctx.db, found),
      source_code: found.source_code,
      check_report: found.check_report,
    });
  }),

  // Конструктор документов
  route("GET", "/student/documents", "student", (ctx) => {
    const student = me(ctx);
    let list = ctx.db.documents.filter((document) => document.student_id === student.id);
    if (ctx.query.doc_type) list = list.filter((document) => document.doc_type === ctx.query.doc_type);
    list.sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.id - a.id);
    return ok(list.map(documentRead));
  }),
  route("POST", "/student/documents", "student", (ctx) => {
    const student = me(ctx);
    const docType = textOf(ctx.body.doc_type) ?? "";
    if (!DOC_TYPES.includes(docType)) fail(422, "VALIDATION_ERROR", "Неизвестный тип документа");
    const title = (textOf(ctx.body.title) ?? "").trim();
    if (!title || title.length > 200) fail(422, "VALIDATION_ERROR", "Название: от 1 до 200 символов");

    let assignmentId: number | null = null;
    const linked = numberOf(ctx.body.assignment_id);
    if (linked !== null) {
      const assignment = visibleAssignment(ctx.db, linked, student);
      if (assignment.task_kind !== "document" || assignment.document_type !== docType) {
        fail(422, "DOCUMENT_TYPE_MISMATCH", "Тип документа не совпадает с заданием");
      }
      assignmentId = assignment.id;
    }

    const now = nowIso();
    const document = insert(ctx.db, "documents", ctx.db.documents, {
      student_id: student.id,
      assignment_id: assignmentId,
      doc_type: docType,
      title,
      data: asObject(ctx.body.data),
      last_check: null,
      last_checked_at: null,
      is_submitted: false,
      created_at: now,
      updated_at: now,
    });
    return created(documentRead(document));
  }),
  route("GET", "/student/documents/:id", "student", (ctx) =>
    ok(documentRead(ownDocument(ctx.db, ctx.id, me(ctx)))),
  ),
  route("PUT", "/student/documents/:id", "student", (ctx) => {
    const document = ownDocument(ctx.db, ctx.id, me(ctx));
    if (ctx.body.title !== undefined) {
      const title = (textOf(ctx.body.title) ?? "").trim();
      if (!title || title.length > 200) fail(422, "VALIDATION_ERROR", "Название: от 1 до 200 символов");
      document.title = title;
    }
    if (ctx.body.data !== undefined) {
      const data = ctx.body.data;
      if (data === null || typeof data !== "object" || Array.isArray(data)) {
        fail(422, "VALIDATION_ERROR", "Поле «data» — объект с полями документа");
      }
      document.data = data as Record<string, unknown>;
    }
    document.updated_at = nowIso();
    return ok(documentRead(document));
  }),
  route("DELETE", "/student/documents/:id", "student", (ctx) => {
    const document = ownDocument(ctx.db, ctx.id, me(ctx));
    ctx.db.documents = ctx.db.documents.filter((item) => item.id !== document.id);
    ctx.db.submissions = ctx.db.submissions.map((submission) =>
      submission.document_id === document.id ? { ...submission, document_id: null } : submission,
    );
    return noContent();
  }),
  route("POST", "/student/documents/:id/check", "student", (ctx) => {
    const document = ownDocument(ctx.db, ctx.id, me(ctx));
    const result = validateDocument(document.doc_type, document.data);
    const now = nowIso();
    document.last_check = { ...result, checked_at: now };
    document.last_checked_at = now;
    return ok(result);
  }),
  route("POST", "/student/documents/:id/submit", "student", (ctx) => {
    const student = me(ctx);
    const document = ownDocument(ctx.db, ctx.id, student);
    const linked = numberOf(ctx.body.assignment_id) ?? document.assignment_id;
    if (linked === null) fail(422, "VALIDATION_ERROR", "Укажите задание, к которому относится документ");
    const assignment = visibleAssignment(ctx.db, linked, student);
    const submission = submitDocument(ctx.db, document, assignment, student);
    return created(submissionView(ctx.db, submission));
  }),

  // Оценки и посещаемость
  route("GET", "/student/grades", "student", (ctx) => {
    const student = me(ctx);
    return ok(
      visibleAssignments(ctx.db, student).map((assignment) => {
        const material = orFail(find(ctx.db.materials, assignment.material_id), "Материал", assignment.material_id);
        const grade = gradeOf(ctx.db, assignment.id, student.id);
        const status = grade ? "graded" : submissionsOf(ctx.db, assignment.id, student.id).length > 0 ? "submitted" : "none";
        return {
          assignment_id: assignment.id,
          assignment_title: material.title,
          max_score: assignment.max_score,
          status,
          score: grade ? grade.score : null,
          feedback: grade?.feedback ?? null,
          graded_at: grade ? grade.graded_at : null,
        };
      }),
    );
  }),
  route("GET", "/student/attendance", "student", (ctx) => {
    const student = me(ctx);
    const { db } = ctx;
    const lessons = student.group_id === null ? [] : db.lessons.filter((lesson) => lesson.group_id === student.group_id);
    lessons.sort((a, b) => b.lesson_date.localeCompare(a.lesson_date) || b.id - a.id);
    const records = new Map(
      db.attendance.filter((record) => record.student_id === student.id).map((record) => [record.lesson_id, record.status]),
    );
    const counted = [...records.values()].filter((status) => status !== "excused");
    const attended = counted.filter((status) => status === "present" || status === "late").length;
    return ok({
      items: lessons.map((lesson) => ({
        lesson_id: lesson.id,
        lesson_date: lesson.lesson_date,
        topic: lesson.topic,
        status: records.get(lesson.id) ?? null,
      })),
      attended,
      total_lessons: counted.length,
      attendance_percent: counted.length ? Math.round((attended * 100 * 10) / counted.length) / 10 : null,
    });
  }),
];
