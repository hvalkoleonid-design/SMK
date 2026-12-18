import { fail } from "@/lib/local/common";

/** Правила согласованности (повтор backend/app/services/rules.py). */

const TASK_LABELS: Record<string, string> = {
  stdio: "ввод-вывод",
  unit: "юнит-тесты",
  style: "проверка стиля PEP8",
  document: "конструктор документов",
};

export function checkMaterialFields(
  kind: string,
  textContent: string | null | undefined,
  videoUrl: string | null | undefined,
): void {
  if (kind === "lecture" && !(textContent ?? "").trim()) {
    fail(422, "MATERIAL_RULE", "Для лекции укажите текст. PDF можно прикрепить после создания материала");
  }
  if (kind === "video" && !videoUrl) fail(422, "MATERIAL_RULE", "Для видео укажите ссылку (video_url)");
  if (videoUrl && !/^https?:\/\//.test(videoUrl)) {
    fail(422, "MATERIAL_RULE", "Ссылка на видео должна начинаться с http:// или https://");
  }
}

export function checkAssignmentFields(
  specialty: string,
  taskKind: string,
  language: string | null,
  documentType: string | null,
): void {
  if (specialty === "09.02.07") {
    if (taskKind === "document") fail(422, "ASSIGNMENT_RULE", "Для 09.02.07 тип «document» недоступен");
    if (language === null) fail(422, "ASSIGNMENT_RULE", "Для задания 09.02.07 выберите язык программирования");
    if (taskKind === "style" && language !== "python") {
      fail(422, "ASSIGNMENT_RULE", "Проверка стиля PEP8 доступна только для Python");
    }
    if (documentType !== null) fail(422, "ASSIGNMENT_RULE", "Тип документа задаётся только для 38.02.01");
    return;
  }
  if (taskKind !== "document") fail(422, "ASSIGNMENT_RULE", "Для 38.02.01 доступен только тип «document»");
  if (documentType === null) fail(422, "ASSIGNMENT_RULE", "Выберите тип документа (баланс, счёт-фактура и т. д.)");
  if (language !== null) fail(422, "ASSIGNMENT_RULE", "Язык программирования не используется для 38.02.01");
}

export interface TestInput {
  stdin?: string | null;
  expected_output?: string | null;
  call_expr?: string | null;
  expected_value?: string | null;
}

export function checkTestsForTask(taskKind: string, tests: TestInput[]): void {
  const label = TASK_LABELS[taskKind] ?? taskKind;

  if (taskKind === "style" || taskKind === "document") {
    if (tests.length > 0) fail(422, "TESTS_NOT_ALLOWED", `Для задания типа «${label}» тесты не используются`);
    return;
  }
  if (tests.length === 0) fail(422, "TESTS_REQUIRED", "Добавьте хотя бы один тест");

  tests.forEach((test, index) => {
    const number = index + 1;
    if (taskKind === "stdio") {
      if (test.expected_output === null || test.expected_output === undefined) {
        fail(422, "TEST_INVALID", `Тест ${number}: укажите expected_output`);
      }
      if (test.call_expr) fail(422, "TEST_INVALID", `Тест ${number}: для ввода-вывода поле call_expr не используется`);
    } else if (taskKind === "unit") {
      if (!test.call_expr) fail(422, "TEST_INVALID", `Тест ${number}: укажите call_expr, например solve(2, 3)`);
      if (test.expected_value === null || test.expected_value === undefined) {
        fail(422, "TEST_INVALID", `Тест ${number}: укажите expected_value (JSON)`);
      }
      try {
        JSON.parse(test.expected_value);
      } catch {
        fail(422, "TEST_INVALID", `Тест ${number}: expected_value должен быть JSON`);
      }
    }
  });
}

/** Проверяет, что задание принимает код на этом языке. */
export function ensureRunnable(
  assignment: { specialty_code: string; task_kind: string; language: string | null },
  language: string,
): void {
  if (assignment.specialty_code !== "09.02.07" || assignment.task_kind === "document") {
    fail(422, "NOT_CODE_TASK", "Проверка кода доступна только для заданий 09.02.07");
  }
  if (assignment.language !== language) {
    fail(422, "LANGUAGE_MISMATCH", `Язык задания: ${assignment.language ?? "не задан"}`);
  }
}
