"""Проверка решений: вердикты, юнит-стенд, стиль PEP8. Piston заменён на FakeProvider."""

from types import SimpleNamespace

import pytest

from app.core.errors import AppError
from app.models.enums import CodeLanguage, SpecialtyCode, TaskKind
from app.services.execution.base import RunResult, StageResult
from app.services.execution.harness import build_unit_program
from app.services.execution.runner import (
    CheckSpec,
    TestSpec,
    classify_run,
    compare_unit,
    ensure_runnable,
    normalize_output,
    parse_markers,
    run_check,
    run_single,
)
from tests.fakes import FakeProvider, sum_stdin, unit_returns_five


def _stdio_spec(*tests: TestSpec, time_limit_ms: int = 5000) -> CheckSpec:
    return CheckSpec(
        task_kind=TaskKind.STDIO,
        language=CodeLanguage.PYTHON,
        max_score=100,
        time_limit_ms=time_limit_ms,
        memory_limit_mb=256,
        tests=tests,
    )


VISIBLE = TestSpec(1, 1, False, 1.0, "2 3\n", "5\n", None, None)
HIDDEN = TestSpec(2, 2, True, 1.0, "-1 1\n", "0\n", None, None)


def test_accepted_when_all_stdio_tests_pass():
    report = run_check(_stdio_spec(VISIBLE, HIDDEN), CodeLanguage.PYTHON, "print(1)", FakeProvider(sum_stdin))
    assert report["verdict"] == "accepted"
    assert report["summary"] == {"passed": 2, "total": 2}
    assert report["score_preview"] == 100.0


def test_hidden_tests_are_not_revealed_to_student():
    report = run_check(_stdio_spec(VISIBLE, HIDDEN), CodeLanguage.PYTHON, "print(1)", FakeProvider(sum_stdin))
    hidden_item = next(item for item in report["tests"] if item["hidden"])
    assert "input" not in hidden_item
    assert "expected" not in hidden_item
    assert "actual" not in hidden_item


def test_teacher_dry_run_reveals_hidden_tests():
    report = run_check(
        _stdio_spec(VISIBLE, HIDDEN),
        CodeLanguage.PYTHON,
        "print(1)",
        FakeProvider(sum_stdin),
        reveal_hidden=True,
    )
    hidden_item = next(item for item in report["tests"] if item["hidden"])
    assert hidden_item["input"] == "-1 1\n"


def test_wrong_answer_when_output_differs():
    provider = FakeProvider(lambda request: "0\n")
    report = run_check(_stdio_spec(VISIBLE), CodeLanguage.PYTHON, "print(0)", provider)
    assert report["verdict"] == "wrong_answer"
    assert report["score_preview"] == 0.0


def test_output_comparison_ignores_trailing_spaces_and_newlines():
    assert normalize_output("5  \n\n") == normalize_output("5")
    assert normalize_output("a\r\nb\n") == "a\nb"


def test_compilation_error_stops_checking():
    result = RunResult(
        run=StageResult(),
        compile=StageResult(stderr="main.cpp:1: error", code=1),
    )
    spec = _stdio_spec(VISIBLE, HIDDEN)
    report = run_check(spec, CodeLanguage.CPP, "int main(", FakeProvider(result=result))
    assert report["verdict"] == "compilation_error"
    assert "error" in report["compile_error"]


@pytest.mark.parametrize(
    ("run", "verdict"),
    [
        (StageResult(status="TO"), "time_limit"),
        (StageResult(signal="SIGKILL"), "memory_limit"),
        (StageResult(status="RE", code=1, stderr="Traceback"), "runtime_error"),
        (StageResult(status="OL"), "runtime_error"),
        (StageResult(code=0, stdout="ok"), None),
    ],
)
def test_classify_run_maps_piston_statuses(run, verdict):
    assert classify_run(RunResult(run=run))[0] == verdict


def test_unit_program_contains_harness_and_student_code():
    files = build_unit_program(CodeLanguage.PYTHON, "def solve(a, b):\n    return a + b\n", ["solve(2, 3)"], "lmsabc")
    assert files[0].name == "main.py"
    assert "def solve" in files[0].content
    assert "solve(2, 3)" in files[0].content


def test_unit_tests_pass_with_fake_harness_output():
    spec = CheckSpec(
        task_kind=TaskKind.UNIT,
        language=CodeLanguage.PYTHON,
        max_score=100,
        time_limit_ms=5000,
        memory_limit_mb=256,
        tests=(TestSpec(1, 1, False, 1.0, None, None, "solve(2, 3)", "5"),),
    )
    provider = FakeProvider(unit_returns_five)
    report = run_check(spec, CodeLanguage.PYTHON, "def solve(a, b):\n    return a + b\n", provider)
    assert report["verdict"] == "accepted"


def test_unit_missing_marker_becomes_runtime_error():
    spec = CheckSpec(
        task_kind=TaskKind.UNIT,
        language=CodeLanguage.PYTHON,
        max_score=100,
        time_limit_ms=5000,
        memory_limit_mb=256,
        tests=(TestSpec(1, 1, False, 1.0, None, None, "solve(2, 3)", "5"),),
    )
    provider = FakeProvider(result=RunResult(run=StageResult(status="RE", code=1, stderr="NameError")))
    report = run_check(spec, CodeLanguage.PYTHON, "print(1)", provider)
    assert report["verdict"] == "runtime_error"


def test_compare_unit_for_python_json_and_cpp_text():
    assert compare_unit(CodeLanguage.PYTHON, "[1, 2]", "[1, 2]")
    assert not compare_unit(CodeLanguage.PYTHON, "[1, 3]", "[1, 2]")
    assert compare_unit(CodeLanguage.CPP, "5", "5")
    assert compare_unit(CodeLanguage.CPP, "hello", '"hello"')
    assert compare_unit(CodeLanguage.CPP, "1", "true")


def test_parse_markers_ignores_foreign_output():
    stdout = "debug line\nlmsX 1 OK 5\nlmsX 2 ERR TypeError\n"
    assert parse_markers(stdout, "lmsX") == {1: ("OK", "5"), 2: ("ERR", "TypeError")}


def test_style_check_reports_pep8_violations():
    spec = CheckSpec(
        task_kind=TaskKind.STYLE,
        language=CodeLanguage.PYTHON,
        max_score=100,
        time_limit_ms=5000,
        memory_limit_mb=256,
        tests=(),
    )
    bad = run_check(spec, CodeLanguage.PYTHON, "x=1\n", FakeProvider(sum_stdin))
    assert bad["verdict"] == "style_failed"
    assert any(issue["code"] == "E225" for issue in bad["style"])

    good = run_check(spec, CodeLanguage.PYTHON, "x = 1\n", FakeProvider(sum_stdin))
    assert good["verdict"] == "accepted"


def test_policy_violation_never_reaches_provider():
    provider = FakeProvider(sum_stdin)
    report = run_check(_stdio_spec(VISIBLE), CodeLanguage.PYTHON, "import os\n", provider)
    assert report["verdict"] == "rejected_by_policy"
    assert report["policy"]["ok"] is False
    assert provider.calls == []


def test_run_single_returns_status_and_output():
    provider = FakeProvider(sum_stdin)
    result = run_single(CodeLanguage.PYTHON, "print(1)", "2 3", provider, 5000, 256)
    assert result["status"] == "ok"
    assert result["stdout"] == "5\n"


def test_ensure_runnable_rejects_wrong_language_and_specialty():
    programming = SimpleNamespace(
        specialty_code=SpecialtyCode.IS_09, task_kind=TaskKind.STDIO, language=CodeLanguage.PYTHON
    )
    with pytest.raises(AppError) as info:
        ensure_runnable(programming, CodeLanguage.CPP)
    assert info.value.code == "LANGUAGE_MISMATCH"

    economics = SimpleNamespace(specialty_code=SpecialtyCode.ECON_38, task_kind=TaskKind.DOCUMENT, language=None)
    with pytest.raises(AppError) as econ_info:
        ensure_runnable(economics, CodeLanguage.PYTHON)
    assert econ_info.value.code == "NOT_CODE_TASK"
