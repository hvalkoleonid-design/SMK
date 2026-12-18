"""Прогон кода студента по тестам задания и сборка отчёта проверки.

Порядок: политика безопасности → (стиль | юнит-тесты | ввод-вывод) → вердикт → отчёт.
Скрытые тесты в отчёте для студента не раскрываются (поля input/expected/actual опускаются).
"""

import json
import re
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.core.config import settings
from app.core.errors import AppError
from app.models import Assignment
from app.models.enums import CodeLanguage, SpecialtyCode, TaskKind
from app.security.static_check import Violation, check_policy
from app.services.execution.base import ExecutionProvider, RunRequest, RunResult, SourceFile
from app.services.execution.harness import FILE_NAMES, build_unit_program
from app.services.lint import lint_python

OUTPUT_LIMIT = 2000
# Если тесты упали по разным причинам, в вердикте показываем самую «серьёзную».
VERDICT_PRIORITY = ("compilation_error", "time_limit", "memory_limit", "runtime_error", "wrong_answer")


@dataclass(frozen=True)
class TestSpec:
    id: int
    position: int
    hidden: bool
    weight: float
    stdin: str | None
    expected_output: str | None
    call_expr: str | None
    expected_value: str | None


@dataclass(frozen=True)
class CheckSpec:
    task_kind: TaskKind
    language: CodeLanguage | None
    max_score: float
    time_limit_ms: int
    memory_limit_mb: int
    tests: tuple[TestSpec, ...]


@dataclass
class Outcome:
    test: TestSpec
    passed: bool
    verdict: str
    time_ms: int | None
    actual: str | None
    error: str | None


def spec_from_assignment(assignment: Assignment) -> CheckSpec:
    tests = tuple(
        TestSpec(
            id=test.id,
            position=test.position,
            hidden=test.is_hidden,
            weight=float(test.weight),
            stdin=test.stdin,
            expected_output=test.expected_output,
            call_expr=test.call_expr,
            expected_value=test.expected_value,
        )
        for test in sorted(assignment.tests, key=lambda item: item.position)
    )
    return CheckSpec(
        task_kind=assignment.task_kind,
        language=assignment.language,
        max_score=float(assignment.max_score),
        time_limit_ms=assignment.time_limit_ms,
        memory_limit_mb=assignment.memory_limit_mb,
        tests=tests,
    )


def ensure_runnable(assignment: Assignment, language: CodeLanguage) -> None:
    """Проверяет, что задание принимает код на этом языке."""
    if assignment.specialty_code != SpecialtyCode.IS_09 or assignment.task_kind == TaskKind.DOCUMENT:
        raise AppError(422, "NOT_CODE_TASK", "Проверка кода доступна только для заданий 09.02.07")
    if assignment.language != language:
        expected = assignment.language.value if assignment.language else "не задан"
        raise AppError(422, "LANGUAGE_MISMATCH", f"Язык задания: {expected}")


def normalize_output(text: str) -> str:
    """Сравнение вывода: переводы строк и пробелы справа не важны, регистр важен."""
    lines = [line.rstrip() for line in text.replace("\r\n", "\n").split("\n")]
    while lines and lines[-1] == "":
        lines.pop()
    return "\n".join(lines)


def compare_unit(language: CodeLanguage, payload: str, expected_value: str | None) -> bool:
    try:
        expected = json.loads(expected_value or "null")
    except ValueError:
        return False

    if language == CodeLanguage.CPP:
        # C++ печатает значение текстом, поэтому сравниваем с его текстовым представлением.
        actual_text = payload.strip()
        if isinstance(expected, str):
            return actual_text == expected
        if isinstance(expected, bool):
            return actual_text == ("1" if expected else "0")
        return actual_text == json.dumps(expected)

    try:
        actual = json.loads(payload)
    except ValueError:
        return False
    return bool(actual == expected)


def parse_markers(stdout: str, nonce: str) -> dict[int, tuple[str, str]]:
    pattern = re.compile(rf"{re.escape(nonce)} (\d+) (OK|ERR)(?: ([^\r\n]*))?")
    results: dict[int, tuple[str, str]] = {}
    for match in pattern.finditer(stdout):
        results[int(match.group(1))] = (match.group(2), (match.group(3) or "").strip())
    return results


def classify_run(result: RunResult) -> tuple[str | None, str | None]:
    """Возвращает (вердикт, сообщение) или (None, None), если программа выполнилась успешно."""
    compile_stage = result.compile
    if compile_stage is not None and (compile_stage.code not in (0, None) or compile_stage.signal):
        return "compilation_error", _cut(compile_stage.stderr or compile_stage.message or "Ошибка компиляции")

    run = result.run
    if run.status == "TO":
        return "time_limit", "Превышен лимит времени выполнения"
    if run.status in ("OL", "EL"):
        return "runtime_error", "Превышен лимит объёма вывода"
    if run.signal == "SIGKILL":
        # Piston не выделяет память отдельным статусом: принудительное завершение считаем лимитом памяти.
        return "memory_limit", "Процесс завершён принудительно (вероятно, превышен лимит памяти)"
    if run.status in ("RE", "SG", "XX") or run.signal or run.code not in (0, None):
        return "runtime_error", _cut(run.stderr or run.message or "Ошибка выполнения программы")
    return None, None


def _cut(text: str | None) -> str | None:
    if text is None:
        return None
    return text if len(text) <= OUTPUT_LIMIT else text[:OUTPUT_LIMIT] + "\n…(вывод обрезан)"


def _execute(
    provider: ExecutionProvider,
    language: CodeLanguage,
    files: list[SourceFile],
    stdin: str,
    time_limit_ms: int,
    memory_limit_mb: int,
) -> RunResult:
    return provider.run(
        RunRequest(
            language=language,
            files=files,
            stdin=stdin,
            run_timeout_ms=time_limit_ms,
            compile_timeout_ms=settings.compile_timeout_ms,
            memory_limit_mb=memory_limit_mb,
        )
    )


def _run_stdio(
    spec: CheckSpec, language: CodeLanguage, source: str, provider: ExecutionProvider
) -> tuple[list[Outcome], str | None]:
    outcomes: list[Outcome] = []
    for test in spec.tests:
        result = _execute(
            provider,
            language,
            [SourceFile(FILE_NAMES[language], source)],
            test.stdin or "",
            spec.time_limit_ms,
            spec.memory_limit_mb,
        )
        verdict, message = classify_run(result)
        if verdict == "compilation_error":
            return [], message
        if verdict is not None:
            outcomes.append(Outcome(test, False, verdict, result.run.wall_time_ms, None, message))
            continue
        actual = result.run.stdout
        passed = normalize_output(actual) == normalize_output(test.expected_output or "")
        outcomes.append(
            Outcome(test, passed, "ok" if passed else "wrong_answer", result.run.wall_time_ms, actual, None)
        )
    return outcomes, None


def _run_unit(
    spec: CheckSpec, language: CodeLanguage, source: str, provider: ExecutionProvider
) -> tuple[list[Outcome], str | None]:
    nonce = f"lms{uuid.uuid4().hex[:16]}"
    calls = [test.call_expr or "" for test in spec.tests]
    files = build_unit_program(language, source, calls, nonce)
    result = _execute(provider, language, files, "", spec.time_limit_ms, spec.memory_limit_mb)
    verdict, message = classify_run(result)
    if verdict == "compilation_error":
        return [], message

    markers = parse_markers(result.run.stdout, nonce)
    outcomes: list[Outcome] = []
    for index, test in enumerate(spec.tests, start=1):
        time_ms = result.run.wall_time_ms
        if index in markers:
            status, payload = markers[index]
            if status == "OK":
                passed = compare_unit(language, payload, test.expected_value)
                outcomes.append(
                    Outcome(test, passed, "ok" if passed else "wrong_answer", time_ms, payload, None)
                )
            else:
                outcomes.append(Outcome(test, False, "runtime_error", time_ms, None, payload or "Ошибка в тесте"))
        else:
            outcomes.append(
                Outcome(
                    test,
                    False,
                    verdict or "runtime_error",
                    time_ms,
                    None,
                    message or "Программа завершилась до выполнения теста",
                )
            )
    return outcomes, None


def _aggregate(outcomes: list[Outcome]) -> str:
    if not outcomes:
        return "runtime_error"
    failed = {outcome.verdict for outcome in outcomes if not outcome.passed}
    if not failed:
        return "accepted"
    for verdict in VERDICT_PRIORITY:
        if verdict in failed:
            return verdict
    return "wrong_answer"


def _report(
    spec: CheckSpec,
    verdict: str,
    outcomes: list[Outcome],
    reveal_hidden: bool,
    *,
    style: list[dict[str, Any]] | None = None,
    violations: list[Violation] | None = None,
    compile_error: str | None = None,
) -> dict[str, Any]:
    total_weight = sum(outcome.test.weight for outcome in outcomes)
    passed_weight = sum(outcome.test.weight for outcome in outcomes if outcome.passed)
    if total_weight:
        score_preview: float | None = round(spec.max_score * passed_weight / total_weight, 2)
    else:
        score_preview = spec.max_score if verdict == "accepted" else 0.0

    tests: list[dict[str, Any]] = []
    for outcome in outcomes:
        item: dict[str, Any] = {
            "id": outcome.test.id,
            "position": outcome.test.position,
            "passed": outcome.passed,
            "hidden": outcome.test.hidden,
            "verdict": outcome.verdict,
            "time_ms": outcome.time_ms,
        }
        if reveal_hidden or not outcome.test.hidden:
            is_unit = spec.task_kind == TaskKind.UNIT
            item["input"] = outcome.test.call_expr if is_unit else outcome.test.stdin
            item["expected"] = outcome.test.expected_value if is_unit else outcome.test.expected_output
            item["actual"] = _cut(outcome.actual)
            item["error"] = _cut(outcome.error)
        tests.append(item)

    passed_count = sum(1 for outcome in outcomes if outcome.passed)
    violation_list = [violation.to_dict() for violation in violations or []]
    return {
        "verdict": verdict,
        "summary": {"passed": passed_count, "total": len(outcomes)},
        "score_preview": score_preview,
        "tests": tests,
        "style": style or [],
        "policy": {"ok": not violation_list, "violations": violation_list},
        "compile_error": _cut(compile_error),
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }


def run_check(
    spec: CheckSpec,
    language: CodeLanguage,
    source: str,
    provider: ExecutionProvider,
    reveal_hidden: bool = False,
) -> dict[str, Any]:
    """Полная проверка решения. reveal_hidden=True — только для преподавателя (dry-run)."""
    violations = check_policy(language, source)
    if violations:
        return _report(spec, "rejected_by_policy", [], reveal_hidden, violations=violations)

    if spec.task_kind == TaskKind.STYLE:
        issues = lint_python(source)
        failed = any(issue["code"][:1] in ("E", "F") for issue in issues)
        return _report(spec, "style_failed" if failed else "accepted", [], reveal_hidden, style=issues)

    if spec.task_kind == TaskKind.UNIT:
        outcomes, compile_error = _run_unit(spec, language, source, provider)
    else:
        outcomes, compile_error = _run_stdio(spec, language, source, provider)

    verdict = "compilation_error" if compile_error else _aggregate(outcomes)
    return _report(spec, verdict, outcomes, reveal_hidden, compile_error=compile_error)


def run_single(
    language: CodeLanguage,
    source: str,
    stdin: str,
    provider: ExecutionProvider,
    time_limit_ms: int,
    memory_limit_mb: int,
) -> dict[str, Any]:
    """Свободный запуск кода («Запустить»), без тестов и без записи в БД."""
    violations = check_policy(language, source)
    if violations:
        return {
            "status": "rejected_by_policy",
            "stdout": "",
            "stderr": "",
            "compile_output": None,
            "violations": [violation.to_dict() for violation in violations],
            "time_ms": None,
        }

    result = _execute(
        provider,
        language,
        [SourceFile(FILE_NAMES[language], source)],
        stdin,
        time_limit_ms,
        memory_limit_mb,
    )
    verdict, _ = classify_run(result)
    compile_output = _cut(result.compile.stderr) if result.compile and result.compile.stderr else None
    return {
        "status": verdict or "ok",
        "stdout": _cut(result.run.stdout) or "",
        "stderr": _cut(result.run.stderr) or "",
        "compile_output": compile_output,
        "violations": [],
        "time_ms": result.run.wall_time_ms,
    }
