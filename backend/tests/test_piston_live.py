"""Интеграционные тесты с настоящим Piston. Пропускаются, если Piston не запущен (docker-compose up piston)."""

import pytest

from app.core.config import settings
from app.models.enums import CodeLanguage
from app.services.execution.base import RunRequest, SourceFile
from app.services.execution.piston import PistonProvider

_provider = PistonProvider(settings.piston_url, timeout_s=30)
_available = _provider.ping()

pytestmark = pytest.mark.skipif(not _available, reason="Piston недоступен: запустите docker-compose up piston")


def test_python_program_runs_and_returns_stdout():
    result = _provider.run(
        RunRequest(CodeLanguage.PYTHON, [SourceFile("main.py", "print(2 + 3)")], stdin="", run_timeout_ms=5000)
    )
    assert result.run.stdout.strip() == "5"


def test_infinite_loop_is_reported_as_timeout():
    result = _provider.run(
        RunRequest(CodeLanguage.PYTHON, [SourceFile("main.py", "while True:\n    pass\n")], run_timeout_ms=1000)
    )
    assert result.run.status == "TO"


def test_cpp_compile_error_is_returned_in_compile_stage():
    result = _provider.run(
        RunRequest(CodeLanguage.CPP, [SourceFile("main.cpp", "int main( {")], run_timeout_ms=5000)
    )
    assert result.compile is not None
    assert result.compile.code not in (0, None)
