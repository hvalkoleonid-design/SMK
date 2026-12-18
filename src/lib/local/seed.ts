import type { DB } from "@/lib/local/model";
import { insert, nextId, nowIso, todayIso } from "@/lib/local/common";

/** Демо-данные автономной версии: те же, что у `python -m app.seed` на сервере. */

const STUDENTS_IS = ["Смирнов Алексей Игоревич", "Кузнецова Анна Олеговна", "Попов Дмитрий Сергеевич"];
const STUDENTS_ECON = ["Соколова Ольга Викторовна", "Морозов Иван Павлович", "Лебедева Екатерина Андреевна"];

const LECTURE_TEXT = `# Введение в алгоритмы

Алгоритм — это конечная последовательность шагов, решающая задачу.

## Свойства алгоритма
- **Дискретность** — шаги выполняются по очереди.
- **Определённость** — каждый шаг однозначен.
- **Результативность** — алгоритм завершается результатом.
`;

export function emptyDb(): DB {
  return {
    seq: {},
    users: [],
    groups: [],
    materials: [],
    assignments: [],
    submissions: [],
    documents: [],
    grades: [],
    lessons: [],
    attendance: [],
  };
}

export function seedDb(): DB {
  const db = emptyDb();
  const now = nowIso();

  const teacher = insert(db, "users", db.users, {
    role: "teacher",
    full_name: "Иванова Мария Петровна",
    specialty_code: null,
    group_id: null,
  });
  const groupIs = insert(db, "groups", db.groups, { name: "ИС-21", specialty_code: "09.02.07", course: 2 });
  const groupEcon = insert(db, "groups", db.groups, { name: "ЭБ-21", specialty_code: "38.02.01", course: 2 });

  for (const name of STUDENTS_IS) {
    insert(db, "users", db.users, { role: "student", full_name: name, specialty_code: "09.02.07", group_id: groupIs.id });
  }
  for (const name of STUDENTS_ECON) {
    insert(db, "users", db.users, { role: "student", full_name: name, specialty_code: "38.02.01", group_id: groupEcon.id });
  }

  const materialBase = {
    group_id: null,
    file_key: null,
    file_name: null,
    mime_type: null,
    video_url: null,
    is_published: true,
    created_by: teacher.id,
    created_at: now,
    updated_at: now,
  };

  insert(db, "materials", db.materials, {
    ...materialBase,
    kind: "lecture",
    title: "Введение в алгоритмы",
    description: "Базовые понятия алгоритмизации",
    specialty_code: "09.02.07",
    text_content: LECTURE_TEXT,
  });
  const practiceIs = insert(db, "materials", db.materials, {
    ...materialBase,
    kind: "practice",
    title: "Сумма двух чисел",
    description: "Напишите программу, которая читает два целых числа и выводит их сумму.",
    specialty_code: "09.02.07",
    text_content: null,
  });
  const practiceEcon = insert(db, "materials", db.materials, {
    ...materialBase,
    kind: "practice",
    title: "Бухгалтерский баланс",
    description: "Составьте бухгалтерский баланс и проверьте его конструктором документов.",
    specialty_code: "38.02.01",
    text_content: null,
  });

  const assignmentIs = insert(db, "assignments", db.assignments, {
    material_id: practiceIs.id,
    specialty_code: "09.02.07",
    task_kind: "stdio",
    language: "python",
    statement: "Программа получает два целых числа в одной строке через пробел и выводит их сумму.",
    starter_code: "a, b = map(int, input().split())\n# ваш код\n",
    document_type: null,
    max_score: 100,
    time_limit_ms: 5000,
    memory_limit_mb: 256,
    deadline: null,
    tests: [],
  });
  assignmentIs.tests = [
    {
      id: nextId(db, "tests"),
      position: 1,
      is_hidden: false,
      weight: 1,
      stdin: "2 3\n",
      expected_output: "5",
      call_expr: null,
      expected_value: null,
    },
    {
      id: nextId(db, "tests"),
      position: 2,
      is_hidden: true,
      weight: 1,
      stdin: "-1 1\n",
      expected_output: "0",
      call_expr: null,
      expected_value: null,
    },
  ];

  insert(db, "assignments", db.assignments, {
    material_id: practiceEcon.id,
    specialty_code: "38.02.01",
    task_kind: "document",
    language: null,
    statement: "Заполните бухгалтерский баланс: актив должен быть равен пассиву.",
    starter_code: null,
    document_type: "balance",
    max_score: 100,
    time_limit_ms: 5000,
    memory_limit_mb: 256,
    deadline: null,
    tests: [],
  });

  insert(db, "lessons", db.lessons, {
    group_id: groupIs.id,
    lesson_date: todayIso(),
    topic: "Введение в алгоритмы",
  });

  return db;
}
