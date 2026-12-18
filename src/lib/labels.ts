export const SPECIALTY_OPTIONS = [
  { value: "09.02.07", label: "09.02.07 — Информационные системы и программирование" },
  { value: "38.02.01", label: "38.02.01 — Экономика и бухгалтерский учёт" },
] as const;

export const MATERIAL_KIND_LABELS: Record<string, string> = {
  lecture: "Лекция",
  video: "Видео",
  practice: "Практика",
};

export const TASK_KIND_LABELS: Record<string, string> = {
  stdio: "Ввод-вывод",
  unit: "Юнит-тесты",
  style: "Проверка PEP8",
  document: "Конструктор документов",
};

export const LANGUAGE_LABELS: Record<string, string> = {
  python: "Python",
  cpp: "C++",
  javascript: "JavaScript",
};

export const DOC_TYPE_LABELS: Record<string, string> = {
  balance: "Бухгалтерский баланс",
  invoice: "Счёт-фактура",
  payment_order: "Платёжное поручение",
  payroll: "Расчёт зарплаты",
  act: "Акт выполненных работ",
};

export const ATTENDANCE_LABELS: Record<string, string> = {
  present: "Присутствовал",
  absent: "Отсутствовал",
  late: "Опоздал",
  excused: "Уважительная",
};

export const SUBMISSION_STATUS_LABELS: Record<string, string> = {
  pending: "Ожидает",
  checked: "Проверено",
  graded: "Оценено",
};

export const VERDICT_LABELS: Record<string, string> = {
  accepted: "Принято",
  wrong_answer: "Неверный ответ",
  runtime_error: "Ошибка выполнения",
  compilation_error: "Ошибка компиляции",
  time_limit: "Превышено время",
  memory_limit: "Превышена память",
  rejected_by_policy: "Запрещено политикой",
  style_failed: "Нарушения стиля",
};

export const RUN_STATUS_LABELS: Record<string, string> = {
  ok: "Выполнено",
  compilation_error: "Ошибка компиляции",
  runtime_error: "Ошибка выполнения",
  time_limit: "Превышено время",
  memory_limit: "Превышена память",
  rejected_by_policy: "Запрещено политикой",
};

export const GRADE_STATUS_LABELS: Record<string, string> = {
  graded: "Оценено",
  submitted: "На проверке",
  none: "Не сдано",
};

export function labelOf(map: Record<string, string>, key: string | null | undefined): string {
  if (!key) return "—";
  return map[key] ?? key;
}

/** Дата без времени (2025-12-31) и дата-время (ISO) в российском формате. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join(".");
  return new Date(value).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" });
}

/** Значение для <input type="datetime-local"> из ISO-строки. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Значение datetime-local → ISO (или null, если поле пустое). */
export function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}
