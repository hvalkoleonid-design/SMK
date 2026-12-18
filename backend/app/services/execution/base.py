"""Общий интерфейс провайдера выполнения кода. Сейчас реализован Piston; Judge0 подключается тем же интерфейсом."""

from dataclasses import dataclass
from typing import Protocol

from app.models.enums import CodeLanguage


@dataclass(frozen=True)
class SourceFile:
    name: str
    content: str


@dataclass(frozen=True)
class RunRequest:
    language: CodeLanguage
    files: list[SourceFile]
    stdin: str = ""
    run_timeout_ms: int = 5000
    compile_timeout_ms: int = 10000
    memory_limit_mb: int = 256


@dataclass
class StageResult:
    """Результат одной стадии (compile или run) по данным Piston."""

    stdout: str = ""
    stderr: str = ""
    code: int | None = None
    signal: str | None = None
    # RE — ошибка выполнения, SG — сигнал, TO — таймаут, OL/EL — лимит вывода, XX — внутренняя ошибка
    status: str | None = None
    message: str | None = None
    wall_time_ms: int | None = None


@dataclass
class RunResult:
    run: StageResult
    compile: StageResult | None = None


class ExecutionProvider(Protocol):
    def run(self, request: RunRequest) -> RunResult: ...
