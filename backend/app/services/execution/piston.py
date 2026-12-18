"""Клиент Piston API: GET /runtimes и POST /execute.

Лимиты времени и памяти передаются в каждом запросе. Формат ответа и статусы
(RE, SG, TO, OL, EL, XX) — по документации Piston: github.com/engineer-man/piston.
"""

import re
import threading
import time
from typing import Any

import httpx

from app.core.config import settings
from app.core.errors import AppError
from app.models.enums import CodeLanguage
from app.services.execution.base import RunRequest, RunResult, StageResult

# Имя рантайма в Piston и допустимые алиасы.
PISTON_LANGUAGES: dict[CodeLanguage, tuple[str, tuple[str, ...]]] = {
    CodeLanguage.PYTHON: ("python", ("py", "python3")),
    CodeLanguage.CPP: ("c++", ("cpp", "g++")),
    CodeLanguage.JAVASCRIPT: ("javascript", ("js", "node")),
}
RUNTIME_CACHE_SECONDS = 600
UNAVAILABLE_MESSAGE = "Сервис выполнения кода недоступен. Запустите Piston (см. docker-compose.yml)"


def _version_key(version: str) -> tuple[int, ...]:
    parts = tuple(int(part) for part in re.findall(r"\d+", version))
    return parts or (0,)


def _stage(data: dict[str, Any] | None) -> StageResult | None:
    if not data:
        return None
    return StageResult(
        stdout=str(data.get("stdout") or ""),
        stderr=str(data.get("stderr") or ""),
        code=data.get("code"),
        signal=data.get("signal"),
        status=data.get("status"),
        message=data.get("message"),
        wall_time_ms=data.get("wall_time"),
    )


class PistonProvider:
    def __init__(self, base_url: str, timeout_s: float, max_concurrency: int = 4) -> None:
        self._base_url = base_url.rstrip("/")
        self._client = httpx.Client(timeout=timeout_s)
        self._slots = threading.BoundedSemaphore(max_concurrency)
        self._lock = threading.Lock()
        self._runtimes: list[dict[str, Any]] = []
        self._loaded_at = 0.0

    def ping(self) -> bool:
        try:
            response = self._client.get(f"{self._base_url}/runtimes", timeout=2.0)
            return response.status_code == 200
        except httpx.HTTPError:
            return False

    def _runtime_list(self) -> list[dict[str, Any]]:
        with self._lock:
            is_fresh = bool(self._runtimes) and time.monotonic() - self._loaded_at < RUNTIME_CACHE_SECONDS
            if is_fresh:
                return self._runtimes
            try:
                response = self._client.get(f"{self._base_url}/runtimes")
                response.raise_for_status()
            except httpx.HTTPError as exc:
                raise AppError(503, "EXECUTION_UNAVAILABLE", UNAVAILABLE_MESSAGE) from exc
            self._runtimes = list(response.json())
            self._loaded_at = time.monotonic()
            return self._runtimes

    def resolve(self, language: CodeLanguage) -> tuple[str, str]:
        """Возвращает (имя рантайма, версия) — выбирается самая новая установленная версия."""
        name, aliases = PISTON_LANGUAGES[language]
        wanted = {name, *aliases}
        candidates = [
            runtime
            for runtime in self._runtime_list()
            if {runtime.get("language", ""), *runtime.get("aliases", [])} & wanted
        ]
        if not candidates:
            raise AppError(503, "EXECUTION_UNAVAILABLE", f"Рантайм «{name}» не установлен в Piston")
        best = max(candidates, key=lambda runtime: _version_key(str(runtime["version"])))
        return str(best["language"]), str(best["version"])

    def run(self, request: RunRequest) -> RunResult:
        name, version = self.resolve(request.language)
        body = {
            "language": name,
            "version": version,
            "files": [{"name": source.name, "content": source.content} for source in request.files],
            "stdin": request.stdin,
            "compile_timeout": request.compile_timeout_ms,
            "compile_cpu_time": request.compile_timeout_ms,
            "compile_memory_limit": -1,
            "run_timeout": request.run_timeout_ms,
            "run_cpu_time": request.run_timeout_ms,
            "run_memory_limit": request.memory_limit_mb * 1024 * 1024,
        }
        with self._slots:  # не больше N одновременных запусков на Piston
            try:
                response = self._client.post(f"{self._base_url}/execute", json=body)
            except httpx.HTTPError as exc:
                raise AppError(503, "EXECUTION_UNAVAILABLE", UNAVAILABLE_MESSAGE) from exc

        if response.status_code >= 400:
            raise AppError(503, "EXECUTION_UNAVAILABLE", f"Piston вернул {response.status_code}: {response.text[:200]}")

        data = response.json()
        run_stage = _stage(data.get("run"))
        if run_stage is None:
            raise AppError(503, "EXECUTION_UNAVAILABLE", "Piston вернул ответ без стадии run")
        return RunResult(run=run_stage, compile=_stage(data.get("compile")))


_provider: PistonProvider | None = None
_provider_lock = threading.Lock()


def get_piston_provider() -> PistonProvider:
    global _provider
    with _provider_lock:
        if _provider is None:
            _provider = PistonProvider(
                settings.piston_url,
                settings.piston_timeout_s,
                settings.piston_max_concurrency,
            )
        return _provider
