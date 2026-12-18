from typing import Any

from pydantic import BaseModel, Field

from app.models.enums import CodeLanguage


class CodeCheckIn(BaseModel):
    language: CodeLanguage
    source_code: str = Field(min_length=1, max_length=65_536)


class RunIn(BaseModel):
    language: CodeLanguage
    source_code: str = Field(min_length=1, max_length=65_536)
    stdin: str = Field(default="", max_length=10_000)


class RunOut(BaseModel):
    status: str
    stdout: str
    stderr: str
    compile_output: str | None
    violations: list[dict[str, Any]]
    time_ms: int | None


class CheckReport(BaseModel):
    verdict: str
    summary: dict[str, int]
    score_preview: float | None
    tests: list[dict[str, Any]]
    style: list[dict[str, Any]]
    policy: dict[str, Any]
    compile_error: str | None
    checked_at: str
