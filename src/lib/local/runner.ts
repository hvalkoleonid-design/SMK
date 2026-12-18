import { fail, nowIso } from "@/lib/local/common";
import { execute, type ExecResult, type StyleIssue } from "@/lib/local/execution";
import type { AssignmentRow, TestRow } from "@/lib/local/model";
import { checkPolicy, type Violation } from "@/lib/local/policy";

/** Лимиты по ТЗ: время выполнения 5 секунд. Память ограничивает сама среда браузера. */
export const RUN_TIME_LIMIT_MS = 5000;

const OUTPUT_LIMIT = 2000;
const VERDICT_PRIORITY = ["compilation_error", "time_limit", "memory_limit", "runtime_error", "wrong_answer"];

export interface CheckSpec {
  taskKind: string;
  language: string | null;
  maxScore: number;
  timeLimitMs: number;
  tests: TestRow[];
}

export interface TestReport {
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

export interface CheckReport {
  verdict: string;
  summary: { passed: number; total: number };
  score_preview: number | null;
  tests: TestReport[];
  style: StyleIssue[];
  policy: { ok: boolean; violations: Violation[] };
  compile_error: string | null;
  checked_at: string;
}

interface Outcome {
  test: TestRow;
  passed: boolean;
  verdict: string;
  timeMs: number | null;
  actual: string | null;
  error: string | null;
}

export function specOf(assignment: AssignmentRow): CheckSpec {
  return {
    taskKind: assignment.task_kind,
    language: assignment.language,
    maxScore: assignment.max_score,
    timeLimitMs: assignment.time_limit_ms,
    tests: [...assignment.tests].sort((a, b) => a.position - b.position),
  };
}

export function cut(text: string | null | undefined): string | null {
  if (text === null || text === undefined) return null;
  return text.length <= OUTPUT_LIMIT ? text : `${text.slice(0, OUTPUT_LIMIT)}\n…(вывод обрезан)`;
}

/** Запуск программы. C++ в автономной версии недоступен: компиляция требует серверного Piston. */
export async function runProgram(
  language: string,
  source: string,
  stdin: string,
  timeMs: number,
  style = false,
): Promise<ExecResult> {
  if (language === "cpp") {
    fail(
      503,
      "EXECUTION_UNAVAILABLE",
      "В автономной версии доступны Python и JavaScript. Компиляция C++ работает только в серверной версии",
    );
  }
  return execute({ language: language as "python" | "javascript", source, stdin, timeMs, style });
}

// ---- Стенд юнит-тестов -----------------------------------------------------

/** Программа студента + вызовы из тестов. Каждый результат печатается с меткой, которую студент не знает. */
export function unitProgram(language: string, source: string, calls: string[], nonce: string): string {
  const mark = JSON.stringify(nonce);
  if (language === "python") {
    return [
      source,
      "",
      "# ---- проверочный стенд LMS ----",
      "import json as __lms_json",
      `__lms_calls = ${JSON.stringify(calls)}`,
      "for __lms_index, __lms_expr in enumerate(__lms_calls, 1):",
      "    try:",
      "        __lms_value = eval(__lms_expr)",
      `        print(${mark}, __lms_index, 'OK', __lms_json.dumps(__lms_value), flush=True)`,
      "    except BaseException as __lms_exc:",
      `        print(${mark}, __lms_index, 'ERR', type(__lms_exc).__name__, flush=True)`,
      "",
    ].join("\n");
  }
  return [
    source,
    "",
    "// ---- проверочный стенд LMS ----",
    `const __lmsCalls = ${JSON.stringify(calls)};`,
    "for (let __lmsI = 0; __lmsI < __lmsCalls.length; __lmsI++) {",
    "  try {",
    "    const __lmsValue = eval(__lmsCalls[__lmsI]);",
    `    console.log(${mark}, __lmsI + 1, 'OK', JSON.stringify(__lmsValue) ?? 'null');`,
    "  } catch (__lmsErr) {",
    `    console.log(${mark}, __lmsI + 1, 'ERR', (__lmsErr && __lmsErr.name) || 'Error');`,
    "  }",
    "}",
    "",
  ].join("\n");
}

function parseMarkers(stdout: string, nonce: string): Map<number, { status: string; payload: string }> {
  const markers = new Map<number, { status: string; payload: string }>();
  const pattern = new RegExp(`${nonce} (\\d+) (OK|ERR)(?: ([^\\r\\n]*))?`, "g");
  for (const match of stdout.matchAll(pattern)) {
    markers.set(Number(match[1]), { status: match[2], payload: (match[3] ?? "").trim() });
  }
  return markers;
}

// ---- Сравнение ------------------------------------------------------------

export function normalizeOutput(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n").map((line) => line.trimEnd());
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines.join("\n");
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

function compareUnit(payload: string, expectedValue: string | null): boolean {
  try {
    return deepEqual(JSON.parse(payload), JSON.parse(expectedValue ?? "null"));
  } catch {
    return false;
  }
}

/** Код результата выполнения → вердикт (как classify_run в backend). */
function classify(result: ExecResult): { verdict: string | null; message: string | null } {
  if (result.status === "TO") return { verdict: "time_limit", message: "Превышен лимит времени выполнения" };
  if (result.status === "RE") {
    return { verdict: "runtime_error", message: cut(result.stderr || "Ошибка выполнения программы") };
  }
  return { verdict: null, message: null };
}

function aggregate(outcomes: Outcome[]): string {
  if (outcomes.length === 0) return "runtime_error";
  const failed = new Set(outcomes.filter((outcome) => !outcome.passed).map((outcome) => outcome.verdict));
  if (failed.size === 0) return "accepted";
  return VERDICT_PRIORITY.find((verdict) => failed.has(verdict)) ?? "wrong_answer";
}

function buildReport(
  spec: CheckSpec,
  verdict: string,
  outcomes: Outcome[],
  revealHidden: boolean,
  extra: { style?: StyleIssue[]; violations?: Violation[] } = {},
): CheckReport {
  const totalWeight = outcomes.reduce((sum, outcome) => sum + outcome.test.weight, 0);
  const passedWeight = outcomes.reduce((sum, outcome) => sum + (outcome.passed ? outcome.test.weight : 0), 0);
  const scorePreview = totalWeight
    ? Math.round((spec.maxScore * passedWeight * 100) / totalWeight) / 100
    : verdict === "accepted"
      ? spec.maxScore
      : 0;

  const tests: TestReport[] = outcomes.map((outcome) => {
    const item: TestReport = {
      id: outcome.test.id,
      position: outcome.test.position,
      passed: outcome.passed,
      hidden: outcome.test.is_hidden,
      verdict: outcome.verdict,
      time_ms: outcome.timeMs,
    };
    if (revealHidden || !outcome.test.is_hidden) {
      const isUnit = spec.taskKind === "unit";
      item.input = isUnit ? outcome.test.call_expr : outcome.test.stdin;
      item.expected = isUnit ? outcome.test.expected_value : outcome.test.expected_output;
      item.actual = cut(outcome.actual);
      item.error = cut(outcome.error);
    }
    return item;
  });

  const violations = extra.violations ?? [];
  return {
    verdict,
    summary: { passed: outcomes.filter((outcome) => outcome.passed).length, total: outcomes.length },
    score_preview: scorePreview,
    tests,
    style: extra.style ?? [],
    policy: { ok: violations.length === 0, violations },
    compile_error: null,
    checked_at: nowIso(),
  };
}

/** Полная проверка решения. revealHidden = true — только для преподавателя (dry-run). */
export async function runCheck(
  spec: CheckSpec,
  language: string,
  source: string,
  revealHidden: boolean,
): Promise<CheckReport> {
  const violations = checkPolicy(language, source);
  if (violations.length > 0) return buildReport(spec, "rejected_by_policy", [], revealHidden, { violations });

  if (spec.taskKind === "style") {
    const result = await runProgram("python", source, "", spec.timeLimitMs, true);
    const failed = result.style.some((issue) => issue.code.startsWith("E") || issue.code.startsWith("F"));
    return buildReport(spec, failed ? "style_failed" : "accepted", [], revealHidden, { style: result.style });
  }

  const outcomes: Outcome[] = [];

  if (spec.taskKind === "unit") {
    const nonce = `lms${Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
    const calls = spec.tests.map((test) => test.call_expr ?? "");
    const result = await runProgram(language, unitProgram(language, source, calls, nonce), "", spec.timeLimitMs);
    const common = classify(result);
    const markers = parseMarkers(result.stdout, nonce);

    spec.tests.forEach((test, position) => {
      const marker = markers.get(position + 1);
      if (marker && marker.status === "OK") {
        const passed = compareUnit(marker.payload, test.expected_value);
        outcomes.push({ test, passed, verdict: passed ? "ok" : "wrong_answer", timeMs: result.wallTimeMs, actual: marker.payload, error: null });
      } else if (marker) {
        outcomes.push({ test, passed: false, verdict: "runtime_error", timeMs: result.wallTimeMs, actual: null, error: marker.payload || "Ошибка в тесте" });
      } else {
        outcomes.push({
          test,
          passed: false,
          verdict: common.verdict ?? "runtime_error",
          timeMs: result.wallTimeMs,
          actual: null,
          error: common.message ?? "Программа завершилась до выполнения теста",
        });
      }
    });
  } else {
    for (const test of spec.tests) {
      const result = await runProgram(language, source, test.stdin ?? "", spec.timeLimitMs);
      const common = classify(result);
      if (common.verdict) {
        outcomes.push({ test, passed: false, verdict: common.verdict, timeMs: result.wallTimeMs, actual: null, error: common.message });
        continue;
      }
      const passed = normalizeOutput(result.stdout) === normalizeOutput(test.expected_output ?? "");
      outcomes.push({ test, passed, verdict: passed ? "ok" : "wrong_answer", timeMs: result.wallTimeMs, actual: result.stdout, error: null });
    }
  }

  return buildReport(spec, aggregate(outcomes), outcomes, revealHidden);
}

/** Свободный запуск («Запустить»): без тестов и без сохранения. */
export async function runSingle(language: string, source: string, stdin: string, timeMs: number) {
  const violations = checkPolicy(language, source);
  if (violations.length > 0) {
    return { status: "rejected_by_policy", stdout: "", stderr: "", compile_output: null, violations, time_ms: null };
  }
  const result = await runProgram(language, source, stdin, timeMs);
  const common = classify(result);
  return {
    status: common.verdict ?? "ok",
    stdout: cut(result.stdout) ?? "",
    stderr: cut(result.stderr) ?? "",
    compile_output: null,
    violations: [] as Violation[],
    time_ms: result.wallTimeMs,
  };
}
