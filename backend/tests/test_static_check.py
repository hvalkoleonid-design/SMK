"""Статическая политика: запрещённые импорты, вызовы, обходы песочницы."""

from app.models.enums import CodeLanguage
from app.security.static_check import check_policy


def _rules(language: CodeLanguage, source: str) -> set[str]:
    return {violation.rule for violation in check_policy(language, source)}


def test_python_safe_code_is_allowed():
    source = "a, b = map(int, input().split())\nprint(a + b)\n"
    assert check_policy(CodeLanguage.PYTHON, source) == []


def test_python_forbidden_imports_are_detected():
    assert "PY_IMPORT" in _rules(CodeLanguage.PYTHON, "import os\nos.system('ls')")
    assert "PY_IMPORT" in _rules(CodeLanguage.PYTHON, "from subprocess import run")
    assert "PY_IMPORT" in _rules(CodeLanguage.PYTHON, "import socket as s")


def test_python_dangerous_calls_are_detected():
    assert "PY_CALL" in _rules(CodeLanguage.PYTHON, "eval('1+1')")
    assert "PY_CALL" in _rules(CodeLanguage.PYTHON, "open('/etc/passwd').read()")


def test_python_sandbox_escape_via_dunder_is_detected():
    source = "x = ().__class__.__bases__[0].__subclasses__()"
    assert "PY_DUNDER" in _rules(CodeLanguage.PYTHON, source)


def test_python_main_guard_is_allowed():
    assert check_policy(CodeLanguage.PYTHON, "if __name__ == '__main__':\n    print(1)\n") == []


def test_python_syntax_error_is_not_a_policy_violation():
    # Синтаксическую ошибку покажет интерпретатор, политика её не трактует как нарушение.
    assert check_policy(CodeLanguage.PYTHON, "def broken(:\n") == []


def test_cpp_system_calls_and_headers_are_detected():
    source = '#include <unistd.h>\nint main() { system("rm -rf /"); }'
    rules = _rules(CodeLanguage.CPP, source)
    assert "CPP_INCLUDE" in rules
    assert "CPP_CALL" in rules


def test_cpp_safe_code_is_allowed():
    source = "#include <iostream>\nint main() { std::cout << 1; }"
    assert check_policy(CodeLanguage.CPP, source) == []


def test_javascript_require_and_process_are_detected():
    assert "JS_IMPORT" in _rules(CodeLanguage.JAVASCRIPT, "const fs = require('fs');")
    assert "JS_MODULE" in _rules(CodeLanguage.JAVASCRIPT, "console.log(process.env)")
    assert "JS_EVAL" in _rules(CodeLanguage.JAVASCRIPT, "eval('1')")


def test_javascript_safe_code_is_allowed():
    source = "const a = 2; const b = 3;\nconsole.log(a + b);\n"
    assert check_policy(CodeLanguage.JAVASCRIPT, source) == []


def test_violations_report_line_numbers():
    violations = check_policy(CodeLanguage.PYTHON, "x = 1\n\nimport os\n")
    assert violations[0].line == 3


def test_oversized_source_is_rejected():
    from app.core.config import settings

    source = "x = 1\n" * (settings.max_code_bytes // 6 + 10)
    assert [v.rule for v in check_policy(CodeLanguage.PYTHON, source)] == ["SIZE"]
