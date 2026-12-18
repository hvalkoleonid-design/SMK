"""Имитация Piston для тестов: без сети и без реального выполнения кода."""

import re
from collections.abc import Callable

from app.services.execution.base import RunRequest, RunResult, StageResult


class FakeProvider:
    """Возвращает заранее заданный вывод и запоминает все запросы."""

    def __init__(
        self,
        stdout_for: Callable[[RunRequest], str] | None = None,
        result: RunResult | None = None,
    ) -> None:
        self.stdout_for = stdout_for
        self.result = result
        self.calls: list[RunRequest] = []

    def run(self, request: RunRequest) -> RunResult:
        self.calls.append(request)
        if self.result is not None:
            return self.result
        assert self.stdout_for is not None, "не задан stdout_for"
        return RunResult(run=StageResult(stdout=self.stdout_for(request), code=0, wall_time_ms=7))


def sum_stdin(request: RunRequest) -> str:
    """Эталонная программа «сумма двух чисел» по stdin."""
    return f"{sum(int(token) for token in request.stdin.split())}\n"


def unit_returns_five(request: RunRequest) -> str:
    """Стенд юнит-тестов: единственный тест solve(2, 3) вернул 5. Метка берётся из файла программы."""
    nonce = re.search(r"(lms[0-9a-f]{16})", request.files[0].content)
    assert nonce is not None, "в программе нет метки стенда"
    return f"{nonce.group(1)} 1 OK 5\n"
