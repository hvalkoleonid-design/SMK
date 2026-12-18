import {
  ATTENDANCE_STATUSES,
  LANGUAGES,
  MATERIAL_KINDS,
  SPECIALTIES,
  TASK_KINDS,
  DOC_TYPES,
  asObject,
  assignmentOf,
  assignmentRead,
  created,
  ensureGroupSpecialty,
  find,
  gradeOf,
  gradeRead,
  groupRead,
  groupsList,
  insert,
  materialRead,
  nextId,
  noContent,
  nowIso,
  numberOf,
  ok,
  orFail,
  route,
  studentBrief,
  studentsOfGroup,
  submissionsOf,
  textOf,
  userRead,
  verdictOf,
  fail,
  type Ctx,
  type RouteDef,
} from "@/lib/local/common";
import type { AssignmentRow, DB, GroupRow, LessonRow, MaterialRow, SubmissionRow, UserRow } from "@/lib/local/model";
import { attachPdf, MAX_IMPORT_BYTES, readUpload } from "@/lib/local/files";
import { buildCsv, decodeCsv, parseCsv } from "@/lib/local/csv";
import { loadFile, removeFile } from "@/lib/local/store";
import { checkAssignmentFields, checkMaterialFields, checkTestsForTask, ensureRunnable, type TestInput } from "@/lib/local/rules";
import { runCheck, specOf } from "@/lib/local/runner";

// ---- Общие помощники ------------------------------------------------------

function must<T>(value: T | undefined, label: string, id: number): T {
  return orFail(value, label, id);
}

function studentOrFail(db: DB, id: number): UserRow {
  const student = db.users.find((user) => user.id === id && user.role === "student");
  if (!student) fail(404, "NOT_FOUND", `Студент не найден: id=${id}`);
  return student;
}

function rangeOf(value: number | null, min: number, max: number, label: string): number {
  if (value === null || value < min || value > max) fail(422, "VALIDATION_ERROR", `${label}: от ${min} до ${max}`);
  return value;
}

function oneOf(value: string | null, allowed: string[], label: string): string {
  if (value === null || !allowed.includes(value)) fail(422, "VALIDATION_ERROR", `Неизвестное значение: ${label}`);
  return value;
}

const createdDesc = (a: MaterialRow, b: MaterialRow) => b.created_at.localeCompare(a.created_at) || b.id - a.id;

/** Удаление материала вместе с заданием, попытками, оценками и файлом (каскад как в backend). */
async function deleteMaterial(db: DB, material: MaterialRow): Promise<void> {
  const assignment = assignmentOf(db, material.id);
  if (assignment) {
    db.submissions = db.submissions.filter((submission) => submission.assignment_id !== assignment.id);
    db.grades = db.grades.filter((grade) => grade.assignment_id !== assignment.id);
    for (const document of db.documents) {
      if (document.assignment_id === assignment.id) document.assignment_id = null;
    }
    db.assignments = db.assignments.filter((item) => item.id !== assignment.id);
  }
  db.materials = db.materials.filter((item) => item.id !== material.id);
  if (material.file_key) await removeFile(material.file_key);
}

function submissionItem(db: DB, submission: SubmissionRow) {
  const student = must(find(db.users, submission.student_id), "Студент", submission.student_id);
  return {
    id: submission.id,
    attempt_no: submission.attempt_no,
    status: submission.status,
    language: submission.language,
    submitted_at: submission.submitted_at,
    checked_at: submission.checked_at,
    student: studentBrief(db, student),
    has_document: submission.document_id !== null,
    verdict: verdictOf(submission),
    grade: gradeOf(db, submission.assignment_id, submission.student_id)?.score ?? null,
  };
}

interface TestDraft extends TestInput {
  is_hidden: boolean;
  weight: number;
}

function toTestDraft(item: unknown): TestDraft {
  const data = asObject(item);
  const weight = numberOf(data.weight) ?? 1;
  if (weight <= 0 || weight > 100) fail(422, "TEST_INVALID", "Вес теста: от 0 до 100");
  return {
    is_hidden: data.is_hidden === true,
    weight,
    stdin: textOf(data.stdin),
    expected_output: textOf(data.expected_output),
    call_expr: textOf(data.call_expr),
    expected_value: textOf(data.expected_value),
  };
}

function replaceTests(db: DB, assignment: AssignmentRow, drafts: TestDraft[]): void {
  checkTestsForTask(assignment.task_kind, drafts);
  assignment.tests = drafts.map((draft, index) => ({
    id: nextId(db, "tests"),
    position: index + 1,
    is_hidden: draft.is_hidden,
    weight: draft.weight,
    stdin: draft.stdin ?? null,
    expected_output: draft.expected_output ?? null,
    call_expr: draft.call_expr ?? null,
    expected_value: draft.expected_value ?? null,
  }));
}

// ---- Журнал ------------------------------------------------------------------

function groupAssignments(db: DB, group: GroupRow): AssignmentRow[] {
  return db.assignments
    .filter((assignment) => {
      const material = find(db.materials, assignment.material_id);
      return (
        assignment.specialty_code === group.specialty_code &&
        material !== undefined &&
        material.is_published &&
        (material.group_id === null || material.group_id === group.id)
      );
    })
    .sort((a, b) => {
      const ma = find(db.materials, a.material_id)?.created_at ?? "";
      const mb = find(db.materials, b.material_id)?.created_at ?? "";
      return ma.localeCompare(mb) || a.id - b.id;
    });
}

function journalCell(db: DB, assignmentId: number, studentId: number) {
  const grade = gradeOf(db, assignmentId, studentId);
  const latest = submissionsOf(db, assignmentId, studentId)[0];
  if (grade) {
    return { assignment_id: assignmentId, score: grade.score, status: "graded", submission_id: latest?.id ?? null };
  }
  if (latest) return { assignment_id: assignmentId, score: null, status: "submitted", submission_id: latest.id };
  return { assignment_id: assignmentId, score: null, status: "none", submission_id: null };
}

function buildJournal(db: DB, group: GroupRow) {
  const assignments = groupAssignments(db, group);
  const students = studentsOfGroup(db, group.id);
  const lessonIds = new Set(db.lessons.filter((lesson) => lesson.group_id === group.id).map((lesson) => lesson.id));

  const attendance = new Map<number, { attended: number; total: number }>();
  for (const record of db.attendance) {
    if (!lessonIds.has(record.lesson_id) || record.status === "excused") continue;
    const stat = attendance.get(record.student_id) ?? { attended: 0, total: 0 };
    stat.total += 1;
    if (record.status === "present" || record.status === "late") stat.attended += 1;
    attendance.set(record.student_id, stat);
  }

  return {
    group: { id: group.id, name: group.name, specialty_code: group.specialty_code, course: group.course },
    assignments: assignments.map((assignment) => {
      const material = must(find(db.materials, assignment.material_id), "Материал", assignment.material_id);
      return {
        id: assignment.id,
        material_id: assignment.material_id,
        title: material.title,
        task_kind: assignment.task_kind,
        max_score: assignment.max_score,
        deadline: assignment.deadline,
      };
    }),
    students: students.map((student) => {
      const stat = attendance.get(student.id) ?? { attended: 0, total: 0 };
      return {
        id: student.id,
        full_name: student.full_name,
        grades: assignments.map((assignment) => journalCell(db, assignment.id, student.id)),
        attended: stat.attended,
        total_lessons: stat.total,
        attendance_percent: stat.total ? Math.round((stat.attended * 100 * 10) / stat.total) / 10 : null,
      };
    }),
  };
}

function attendanceSheet(db: DB, lesson: LessonRow) {
  const records = new Map(
    db.attendance.filter((record) => record.lesson_id === lesson.id).map((record) => [record.student_id, record.status]),
  );
  return {
    lesson: { id: lesson.id, group_id: lesson.group_id, lesson_date: lesson.lesson_date, topic: lesson.topic },
    rows: studentsOfGroup(db, lesson.group_id).map((student) => ({
      student_id: student.id,
      full_name: student.full_name,
      status: records.get(student.id) ?? null,
    })),
  };
}

// ---- Маршруты ---------------------------------------------------------------

export const teacherRoutes: RouteDef[] = [
  // Группы
  route("GET", "/teacher/groups", "teacher", ({ db, query }) => ok(groupsList(db, query.specialty))),
  route("POST", "/teacher/groups", "teacher", ({ db, body }) => {
    const name = (textOf(body.name) ?? "").trim();
    if (name.length < 1 || name.length > 50) fail(422, "VALIDATION_ERROR", "Название группы: от 1 до 50 символов");
    const specialty = oneOf(textOf(body.specialty_code), SPECIALTIES, "специальность");
    const course = rangeOf(numberOf(body.course), 1, 4, "Курс");
    if (db.groups.some((group) => group.name === name)) fail(409, "GROUP_EXISTS", `Группа «${name}» уже существует`);
    const group = insert(db, "groups", db.groups, { name, specialty_code: specialty, course });
    return created(groupRead(db, group));
  }),
  route("PATCH", "/teacher/groups/:id", "teacher", ({ db, id, body }) => {
    const group = must(find(db.groups, id), "Группа", id);
    const next = { name: group.name, specialty_code: group.specialty_code, course: group.course };
    if (body.name !== undefined) {
      const name = (textOf(body.name) ?? "").trim();
      if (!name) fail(422, "VALIDATION_ERROR", "Поле «name» не может быть пустым");
      if (name !== group.name && db.groups.some((item) => item.name === name)) {
        fail(409, "GROUP_EXISTS", `Группа «${name}» уже существует`);
      }
      next.name = name;
    }
    if (body.specialty_code !== undefined) {
      const specialty = oneOf(textOf(body.specialty_code), SPECIALTIES, "специальность");
      if (specialty !== group.specialty_code && studentsOfGroup(db, group.id).length > 0) {
        fail(409, "GROUP_HAS_STUDENTS", "Нельзя сменить специальность группы, в которой есть студенты");
      }
      next.specialty_code = specialty;
    }
    if (body.course !== undefined) next.course = rangeOf(numberOf(body.course), 1, 4, "Курс");
    Object.assign(group, next);
    return ok(groupRead(db, group));
  }),
  route("DELETE", "/teacher/groups/:id", "teacher", async ({ db, id }) => {
    const group = must(find(db.groups, id), "Группа", id);
    if (studentsOfGroup(db, group.id).length > 0) {
      fail(409, "GROUP_HAS_STUDENTS", "В группе есть студенты. Сначала переведите или удалите их");
    }
    for (const material of db.materials.filter((item) => item.group_id === group.id)) {
      await deleteMaterial(db, material);
    }
    const lessonIds = new Set(db.lessons.filter((lesson) => lesson.group_id === group.id).map((lesson) => lesson.id));
    db.attendance = db.attendance.filter((record) => !lessonIds.has(record.lesson_id));
    db.lessons = db.lessons.filter((lesson) => lesson.group_id !== group.id);
    db.groups = db.groups.filter((item) => item.id !== group.id);
    return noContent();
  }),
  route("GET", "/teacher/groups/:id/students", "teacher", ({ db, id }) => {
    const group = must(find(db.groups, id), "Группа", id);
    return ok(studentsOfGroup(db, group.id).map((student) => userRead(db, student)));
  }),

  // Студенты
  route("GET", "/teacher/students", "teacher", ({ db, query }) => {
    let list = db.users.filter((user) => user.role === "student");
    if (query.group_id) list = list.filter((user) => user.group_id === Number(query.group_id));
    if (query.specialty) list = list.filter((user) => user.specialty_code === query.specialty);
    return ok(list.sort((a, b) => a.full_name.localeCompare(b.full_name, "ru")).map((user) => userRead(db, user)));
  }),
  route("POST", "/teacher/students", "teacher", ({ db, body }) => {
    const fullName = (textOf(body.full_name) ?? "").trim();
    if (fullName.length < 2 || fullName.length > 150) fail(422, "VALIDATION_ERROR", "ФИО: от 2 до 150 символов");
    const specialty = oneOf(textOf(body.specialty_code), SPECIALTIES, "специальность");
    const group = must(find(db.groups, numberOf(body.group_id)), "Группа", numberOf(body.group_id) ?? 0);
    ensureGroupSpecialty(group, specialty);
    const student = insert(db, "users", db.users, {
      role: "student",
      full_name: fullName,
      specialty_code: specialty,
      group_id: group.id,
    });
    return created(userRead(db, student));
  }),
  route("POST", "/teacher/students/import", "teacher", async ({ db, form }) => {
    const upload = await readUpload(form, "file", MAX_IMPORT_BYTES);
    const rows = parseCsv(await decodeCsv(upload.blob));
    const groupsByName = new Map(db.groups.map((group) => [group.name, group] as const));
    const errors: { line: number; message: string }[] = [];
    let createdCount = 0;

    rows.forEach((row, index) => {
      const line = index + 1;
      const cells = row.map((cell) => cell.trim());
      if (!cells.some(Boolean)) return;
      if (line === 1 && /^(фио|full_name|name)/i.test(cells[0])) return;
      if (cells.length < 3) {
        errors.push({ line, message: "Ожидается 3 колонки: ФИО;Специальность;Группа" });
        return;
      }
      const [fullName, specialty, groupName] = cells;
      if (fullName.length < 2 || fullName.length > 150) {
        errors.push({ line, message: "ФИО должно содержать от 2 до 150 символов" });
        return;
      }
      if (!SPECIALTIES.includes(specialty)) {
        errors.push({ line, message: `Неизвестная специальность «${specialty}»` });
        return;
      }
      const group = groupsByName.get(groupName);
      if (!group) {
        errors.push({ line, message: `Группа «${groupName}» не найдена` });
        return;
      }
      if (group.specialty_code !== specialty) {
        errors.push({ line, message: `Группа «${groupName}» относится к ${group.specialty_code}, а не к ${specialty}` });
        return;
      }
      insert(db, "users", db.users, { role: "student", full_name: fullName, specialty_code: specialty, group_id: group.id });
      createdCount += 1;
    });

    return ok({ created: createdCount, errors });
  }),
  route("PATCH", "/teacher/students/:id", "teacher", ({ db, id, body }) => {
    const student = studentOrFail(db, id);
    const next = { full_name: student.full_name, group_id: student.group_id };
    if (body.full_name !== undefined) {
      const fullName = (textOf(body.full_name) ?? "").trim();
      if (!fullName) fail(422, "VALIDATION_ERROR", "Поле «full_name» не может быть пустым");
      next.full_name = fullName;
    }
    if (body.group_id !== undefined) {
      const groupId = numberOf(body.group_id);
      const group = must(find(db.groups, groupId), "Группа", groupId ?? 0);
      ensureGroupSpecialty(group, student.specialty_code ?? "");
      next.group_id = group.id;
    }
    Object.assign(student, next);
    return ok(userRead(db, student));
  }),
  route("DELETE", "/teacher/students/:id", "teacher", ({ db, id }) => {
    const student = studentOrFail(db, id);
    db.attendance = db.attendance.filter((record) => record.student_id !== student.id);
    db.grades = db.grades.filter((grade) => grade.student_id !== student.id);
    db.submissions = db.submissions.filter((submission) => submission.student_id !== student.id);
    db.documents = db.documents.filter((document) => document.student_id !== student.id);
    db.users = db.users.filter((user) => user.id !== student.id);
    return noContent();
  }),

  // Материалы
  route("GET", "/teacher/materials", "teacher", ({ db, query }) => {
    let list = [...db.materials];
    if (query.specialty) list = list.filter((item) => item.specialty_code === query.specialty);
    if (query.group_id) list = list.filter((item) => item.group_id === Number(query.group_id));
    if (query.kind) list = list.filter((item) => item.kind === query.kind);
    return ok(list.sort(createdDesc).map((item) => materialRead(db, item)));
  }),
  route("POST", "/teacher/materials", "teacher", ({ db, body, profile }) => {
    const kind = oneOf(textOf(body.kind), MATERIAL_KINDS, "тип материала");
    const title = (textOf(body.title) ?? "").trim();
    if (!title || title.length > 200) fail(422, "VALIDATION_ERROR", "Название: от 1 до 200 символов");
    const specialty = oneOf(textOf(body.specialty_code), SPECIALTIES, "специальность");
    const groupId = numberOf(body.group_id);
    const textContent = textOf(body.text_content);
    const videoUrl = textOf(body.video_url);
    checkMaterialFields(kind, textContent, videoUrl);
    const group = groupId === null ? undefined : must(find(db.groups, groupId), "Группа", groupId);
    if (group) ensureGroupSpecialty(group, specialty);

    const now = nowIso();
    const material = insert(db, "materials", db.materials, {
      kind,
      title,
      description: textOf(body.description),
      specialty_code: specialty,
      group_id: group?.id ?? null,
      text_content: textContent,
      file_key: null,
      file_name: null,
      mime_type: null,
      video_url: videoUrl,
      is_published: typeof body.is_published === "boolean" ? body.is_published : true,
      created_by: profile?.id ?? null,
      created_at: now,
      updated_at: now,
    });
    return created(materialRead(db, material));
  }),
  route("GET", "/teacher/materials/:id", "teacher", ({ db, id }) =>
    ok(materialRead(db, must(find(db.materials, id), "Материал", id))),
  ),
  route("PATCH", "/teacher/materials/:id", "teacher", ({ db, id, body }) => {
    const material = must(find(db.materials, id), "Материал", id);
    const next: MaterialRow = { ...material };
    for (const key of ["kind", "title", "specialty_code", "is_published"]) {
      if (key in body && body[key] === null) fail(422, "VALIDATION_ERROR", `Поле «${key}» не может быть пустым`);
    }
    if (body.kind !== undefined) next.kind = oneOf(textOf(body.kind), MATERIAL_KINDS, "тип материала");
    if (body.title !== undefined) {
      const title = (textOf(body.title) ?? "").trim();
      if (!title || title.length > 200) fail(422, "VALIDATION_ERROR", "Название: от 1 до 200 символов");
      next.title = title;
    }
    if (body.description !== undefined) next.description = textOf(body.description);
    if (body.specialty_code !== undefined) {
      next.specialty_code = oneOf(textOf(body.specialty_code), SPECIALTIES, "специальность");
    }
    if (body.group_id !== undefined) next.group_id = numberOf(body.group_id);
    if (body.text_content !== undefined) next.text_content = textOf(body.text_content);
    if (body.video_url !== undefined) next.video_url = textOf(body.video_url);
    if (body.is_published !== undefined) {
      if (typeof body.is_published !== "boolean") fail(422, "VALIDATION_ERROR", "Поле «is_published» — логическое");
      next.is_published = body.is_published;
    }

    checkMaterialFields(next.kind, next.text_content, next.video_url);
    if (next.group_id !== null) ensureGroupSpecialty(must(find(db.groups, next.group_id), "Группа", next.group_id), next.specialty_code);

    next.updated_at = nowIso();
    Object.assign(material, next);
    return ok(materialRead(db, material));
  }),
  route("DELETE", "/teacher/materials/:id", "teacher", async ({ db, id }) => {
    await deleteMaterial(db, must(find(db.materials, id), "Материал", id));
    return noContent();
  }),
  route("POST", "/teacher/materials/:id/file", "teacher", async ({ db, id, form }) => {
    const material = must(find(db.materials, id), "Материал", id);
    if (material.kind === "video") fail(422, "MATERIAL_RULE", "К видео-материалу нельзя прикрепить PDF");
    await attachPdf(material, form);
    material.updated_at = nowIso();
    return ok(materialRead(db, material));
  }),
  route("GET", "/teacher/materials/:id/file", "teacher", async ({ db, id }) => {
    const material = must(find(db.materials, id), "Материал", id);
    if (!material.file_key) fail(404, "NOT_FOUND", "У материала нет прикреплённого файла");
    const blob = await loadFile(material.file_key);
    if (!blob) fail(404, "NOT_FOUND", "Файл не найден на диске");
    return { blob, filename: material.file_name ?? "material.pdf" };
  }),

  // Задания и тесты
  route("POST", "/teacher/materials/:id/assignment", "teacher", ({ db, id, body }) => {
    const material = must(find(db.materials, id), "Материал", id);
    if (material.kind !== "practice") {
      fail(422, "MATERIAL_RULE", "Задание можно создать только для материала типа «practice»");
    }
    if (assignmentOf(db, material.id)) fail(409, "ASSIGNMENT_EXISTS", "К этому материалу уже привязано задание");

    const taskKind = oneOf(textOf(body.task_kind), TASK_KINDS, "тип задания");
    const language = textOf(body.language);
    if (language !== null && !LANGUAGES.includes(language)) fail(422, "VALIDATION_ERROR", "Неизвестный язык");
    const documentType = textOf(body.document_type);
    if (documentType !== null && !DOC_TYPES.includes(documentType)) fail(422, "VALIDATION_ERROR", "Неизвестный тип документа");
    const statement = textOf(body.statement) ?? "";
    if (!statement.trim()) fail(422, "VALIDATION_ERROR", "Укажите условие задания");
    checkAssignmentFields(material.specialty_code, taskKind, language, documentType);

    const assignment = insert(db, "assignments", db.assignments, {
      material_id: material.id,
      specialty_code: material.specialty_code,
      task_kind: taskKind,
      language,
      statement,
      starter_code: textOf(body.starter_code),
      document_type: documentType,
      max_score: rangeOf(numberOf(body.max_score) ?? 100, 0.01, 999, "Максимум баллов"),
      time_limit_ms: rangeOf(numberOf(body.time_limit_ms) ?? 5000, 100, 5000, "Лимит времени"),
      memory_limit_mb: rangeOf(numberOf(body.memory_limit_mb) ?? 256, 16, 256, "Лимит памяти"),
      deadline: textOf(body.deadline),
      tests: [],
    });
    return created(assignmentRead(assignment));
  }),
  route("GET", "/teacher/assignments/:id", "teacher", ({ db, id }) =>
    ok(assignmentRead(must(find(db.assignments, id), "Задание", id))),
  ),
  route("PATCH", "/teacher/assignments/:id", "teacher", ({ db, id, body }) => {
    const assignment = must(find(db.assignments, id), "Задание", id);
    const next = {
      task_kind: assignment.task_kind,
      language: assignment.language,
      statement: assignment.statement,
      starter_code: assignment.starter_code,
      document_type: assignment.document_type,
      max_score: assignment.max_score,
      time_limit_ms: assignment.time_limit_ms,
      memory_limit_mb: assignment.memory_limit_mb,
      deadline: assignment.deadline,
    };
    if (body.task_kind !== undefined) next.task_kind = oneOf(textOf(body.task_kind), TASK_KINDS, "тип задания");
    if (body.language !== undefined) {
      const language = textOf(body.language);
      if (language !== null && !LANGUAGES.includes(language)) fail(422, "VALIDATION_ERROR", "Неизвестный язык");
      next.language = language;
    }
    if (body.statement !== undefined) {
      const statement = textOf(body.statement);
      if (!statement || !statement.trim()) fail(422, "VALIDATION_ERROR", "Поле «statement» не может быть пустым");
      next.statement = statement;
    }
    if (body.starter_code !== undefined) next.starter_code = textOf(body.starter_code);
    if (body.document_type !== undefined) {
      const documentType = textOf(body.document_type);
      if (documentType !== null && !DOC_TYPES.includes(documentType)) fail(422, "VALIDATION_ERROR", "Неизвестный тип документа");
      next.document_type = documentType;
    }
    if (body.max_score !== undefined) next.max_score = rangeOf(numberOf(body.max_score), 0.01, 999, "Максимум баллов");
    if (body.time_limit_ms !== undefined) next.time_limit_ms = rangeOf(numberOf(body.time_limit_ms), 100, 5000, "Лимит времени");
    if (body.memory_limit_mb !== undefined) next.memory_limit_mb = rangeOf(numberOf(body.memory_limit_mb), 16, 256, "Лимит памяти");
    if (body.deadline !== undefined) next.deadline = textOf(body.deadline);

    checkAssignmentFields(assignment.specialty_code, next.task_kind, next.language, next.document_type);
    checkTestsForTask(next.task_kind, assignment.tests);
    Object.assign(assignment, next);
    return ok(assignmentRead(assignment));
  }),
  route("PUT", "/teacher/assignments/:id/tests", "teacher", ({ db, id, body }) => {
    const assignment = must(find(db.assignments, id), "Задание", id);
    const list = Array.isArray(body.tests) ? body.tests : [];
    if (list.length > 200) fail(422, "VALIDATION_ERROR", "Не больше 200 тестов");
    replaceTests(db, assignment, list.map(toTestDraft));
    return ok(assignmentRead(assignment));
  }),
  route("POST", "/teacher/assignments/:id/tests/import", "teacher", async ({ db, id, form }) => {
    const assignment = must(find(db.assignments, id), "Задание", id);
    const upload = await readUpload(form, "file", MAX_IMPORT_BYTES);
    let data: unknown;
    try {
      data = JSON.parse(new TextDecoder().decode(upload.bytes));
    } catch {
      fail(422, "INVALID_JSON", "Файл тестов должен содержать корректный JSON");
    }
    const items = Array.isArray(data) ? data : asObject(data).tests;
    if (!Array.isArray(items)) fail(422, "INVALID_JSON", 'Ожидается список тестов или объект с ключом «tests»');
    const drafts = items.map((item, index) => {
      try {
        return toTestDraft(item);
      } catch (error) {
        const message = error instanceof Error ? error.message : "неверный формат";
        fail(422, "TEST_INVALID", `Тест ${index + 1}: ${message}`);
      }
    });
    replaceTests(db, assignment, drafts);
    return ok(assignmentRead(assignment));
  }),
  route("POST", "/teacher/assignments/:id/dry-run", "teacher", async ({ db, id, body }) => {
    const assignment = must(find(db.assignments, id), "Задание", id);
    const language = oneOf(textOf(body.language), LANGUAGES, "язык");
    const source = textOf(body.source_code) ?? "";
    if (!source.trim()) fail(422, "VALIDATION_ERROR", "Введите код программы");
    ensureRunnable(assignment, language);
    return ok(await runCheck(specOf(assignment), language, source, true));
  }),

  // Работы студентов и оценки
  route("GET", "/teacher/assignments/:id/submissions", "teacher", ({ db, id, query }) => {
    const assignment = must(find(db.assignments, id), "Задание", id);
    const groupId = query.group_id ? Number(query.group_id) : null;
    const status = query.status || null;
    const latestOnly = query.latest_only !== "false";

    let list = db.submissions.filter(
      (submission) =>
        submission.assignment_id === assignment.id &&
        (status === null || submission.status === status) &&
        (groupId === null || find(db.users, submission.student_id)?.group_id === groupId),
    );
    list.sort((a, b) => b.submitted_at.localeCompare(a.submitted_at) || b.attempt_no - a.attempt_no);
    if (latestOnly) {
      const seen = new Set<number>();
      list = list.filter((submission) => {
        if (seen.has(submission.student_id)) return false;
        seen.add(submission.student_id);
        return true;
      });
    }
    return ok(list.map((submission) => submissionItem(db, submission)));
  }),
  route("GET", "/teacher/submissions/:id", "teacher", ({ db, id }) => {
    const submission = must(find(db.submissions, id), "Работа", id);
    const assignment = must(find(db.assignments, submission.assignment_id), "Задание", submission.assignment_id);
    const material = must(find(db.materials, assignment.material_id), "Материал", assignment.material_id);
    const student = must(find(db.users, submission.student_id), "Студент", submission.student_id);
    const document = submission.document_id === null ? undefined : find(db.documents, submission.document_id);
    const grade = gradeOf(db, submission.assignment_id, submission.student_id);
    const attempts = submissionsOf(db, submission.assignment_id, submission.student_id).reverse();

    return ok({
      id: submission.id,
      assignment_id: submission.assignment_id,
      assignment_title: material.title,
      student: studentBrief(db, student),
      attempt_no: submission.attempt_no,
      status: submission.status,
      language: submission.language,
      source_code: submission.source_code,
      document: document
        ? {
            id: document.id,
            doc_type: document.doc_type,
            title: document.title,
            data: document.data,
            last_check: document.last_check,
            is_submitted: document.is_submitted,
          }
        : null,
      check_report: submission.check_report,
      submitted_at: submission.submitted_at,
      checked_at: submission.checked_at,
      grade: grade ? gradeRead(grade) : null,
      attempts: attempts.map((attempt) => ({
        id: attempt.id,
        attempt_no: attempt.attempt_no,
        status: attempt.status,
        submitted_at: attempt.submitted_at,
        verdict: verdictOf(attempt),
      })),
    });
  }),
  route("PUT", "/teacher/submissions/:id/grade", "teacher", ({ db, id, body, profile }) => {
    const submission = must(find(db.submissions, id), "Работа", id);
    const assignment = must(find(db.assignments, submission.assignment_id), "Задание", submission.assignment_id);
    const score = numberOf(body.score);
    if (score === null || score < 0 || score > 999) fail(422, "VALIDATION_ERROR", "Оценка: число от 0 до 999");
    if (score > assignment.max_score) {
      fail(422, "SCORE_OUT_OF_RANGE", `Оценка не может быть выше максимума: ${assignment.max_score}`);
    }

    const now = nowIso();
    const feedback = textOf(body.feedback);
    let grade = gradeOf(db, assignment.id, submission.student_id);
    if (!grade) {
      grade = insert(db, "grades", db.grades, {
        assignment_id: assignment.id,
        student_id: submission.student_id,
        submission_id: submission.id,
        score,
        feedback: null,
        graded_by: null,
        graded_at: now,
      });
    }
    Object.assign(grade, { submission_id: submission.id, score, feedback, graded_by: profile?.id ?? null, graded_at: now });
    submission.status = "graded";
    if (!submission.checked_at) submission.checked_at = now;
    return ok(gradeRead(grade));
  }),

  // Журнал и посещаемость
  route("GET", "/teacher/groups/:id/journal", "teacher", ({ db, id }) =>
    ok(buildJournal(db, must(find(db.groups, id), "Группа", id))),
  ),
  route("GET", "/teacher/groups/:id/journal/export", "teacher", ({ db, id }) => {
    const group = must(find(db.groups, id), "Группа", id);
    const journal = buildJournal(db, group);
    const header = ["ФИО", ...journal.assignments.map((assignment) => assignment.title), "Посещаемость, %"];
    const rows: (string | number | null)[][] = [header];
    for (const student of journal.students) {
      rows.push([
        student.full_name,
        ...student.grades.map((cell) =>
          cell.status === "graded" ? cell.score : cell.status === "submitted" ? "на проверке" : "",
        ),
        student.attendance_percent ?? "",
      ]);
    }
    return { blob: buildCsv(rows), filename: `journal-group-${group.id}.csv` };
  }),
  route("GET", "/teacher/groups/:id/lessons", "teacher", ({ db, id }) => {
    must(find(db.groups, id), "Группа", id);
    return ok(
      db.lessons
        .filter((lesson) => lesson.group_id === id)
        .sort((a, b) => b.lesson_date.localeCompare(a.lesson_date) || b.id - a.id),
    );
  }),
  route("POST", "/teacher/groups/:id/lessons", "teacher", ({ db, id, body }) => {
    must(find(db.groups, id), "Группа", id);
    const date = textOf(body.lesson_date) ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(422, "VALIDATION_ERROR", "Укажите дату занятия");
    const topic = textOf(body.topic);
    const duplicate = db.lessons.some(
      (lesson) => lesson.group_id === id && lesson.lesson_date === date && lesson.topic === topic,
    );
    if (duplicate) fail(409, "LESSON_EXISTS", "Такое занятие уже создано");
    const lesson = insert(db, "lessons", db.lessons, { group_id: id, lesson_date: date, topic });
    return created(lesson);
  }),
  route("GET", "/teacher/lessons/:id/attendance", "teacher", ({ db, id }) =>
    ok(attendanceSheet(db, must(find(db.lessons, id), "Занятие", id))),
  ),
  route("PUT", "/teacher/lessons/:id/attendance", "teacher", ({ db, id, body }) => {
    const lesson = must(find(db.lessons, id), "Занятие", id);
    const items = (Array.isArray(body.items) ? body.items : []).map((item) => {
      const data = asObject(item);
      const status = textOf(data.status) ?? "";
      if (!ATTENDANCE_STATUSES.includes(status)) fail(422, "VALIDATION_ERROR", "Неизвестный статус посещения");
      return { student_id: numberOf(data.student_id) ?? 0, status };
    });
    const allowed = new Set(studentsOfGroup(db, lesson.group_id).map((student) => student.id));
    const foreign = [...new Set(items.map((item) => item.student_id).filter((studentId) => !allowed.has(studentId)))];
    if (foreign.length > 0) fail(422, "STUDENT_NOT_IN_GROUP", `Студенты не из этой группы: [${foreign.join(", ")}]`);

    for (const item of items) {
      const record = db.attendance.find(
        (entry) => entry.lesson_id === lesson.id && entry.student_id === item.student_id,
      );
      if (record) record.status = item.status;
      else insert(db, "attendance", db.attendance, { lesson_id: lesson.id, student_id: item.student_id, status: item.status });
    }
    return ok(attendanceSheet(db, lesson));
  }),
];
