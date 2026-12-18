from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from app.models.enums import CodeLanguage, DocType, MaterialKind, SpecialtyCode, TaskKind
from app.schemas.common import ORMModel

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class MaterialIn(BaseModel):
    kind: MaterialKind
    title: Title
    description: str | None = Field(default=None, max_length=5000)
    specialty_code: SpecialtyCode
    group_id: int | None = None
    text_content: str | None = Field(default=None, max_length=200_000)
    video_url: str | None = Field(default=None, max_length=500)
    is_published: bool = True


class MaterialUpdate(BaseModel):
    kind: MaterialKind | None = None
    title: Title | None = None
    description: str | None = Field(default=None, max_length=5000)
    specialty_code: SpecialtyCode | None = None
    group_id: int | None = None
    text_content: str | None = Field(default=None, max_length=200_000)
    video_url: str | None = Field(default=None, max_length=500)
    is_published: bool | None = None


class MaterialRead(ORMModel):
    id: int
    kind: MaterialKind
    title: str
    description: str | None
    specialty_code: SpecialtyCode
    group_id: int | None
    text_content: str | None
    file_name: str | None
    mime_type: str | None
    video_url: str | None
    is_published: bool
    has_file: bool
    assignment_id: int | None
    created_at: datetime
    updated_at: datetime


class AssignmentIn(BaseModel):
    task_kind: TaskKind
    language: CodeLanguage | None = None
    statement: str = Field(min_length=1, max_length=50_000)
    starter_code: str | None = Field(default=None, max_length=50_000)
    document_type: DocType | None = None
    max_score: float = Field(default=100, gt=0, le=999)
    time_limit_ms: int = Field(default=5000, ge=100, le=5000)
    memory_limit_mb: int = Field(default=256, ge=16, le=256)
    deadline: datetime | None = None


class AssignmentUpdate(BaseModel):
    task_kind: TaskKind | None = None
    language: CodeLanguage | None = None
    statement: str | None = Field(default=None, min_length=1, max_length=50_000)
    starter_code: str | None = Field(default=None, max_length=50_000)
    document_type: DocType | None = None
    max_score: float | None = Field(default=None, gt=0, le=999)
    time_limit_ms: int | None = Field(default=None, ge=100, le=5000)
    memory_limit_mb: int | None = Field(default=None, ge=16, le=256)
    deadline: datetime | None = None


class TestCaseIn(BaseModel):
    """Один тест. Поля зависят от типа задания: stdio → expected_output, unit → call_expr + expected_value."""

    is_hidden: bool = False
    weight: float = Field(default=1, gt=0, le=100)
    stdin: str | None = Field(default=None, max_length=50_000)
    expected_output: str | None = Field(default=None, max_length=50_000)
    call_expr: str | None = Field(default=None, max_length=500)
    expected_value: str | None = Field(default=None, max_length=50_000)


class TestCaseRead(ORMModel):
    id: int
    position: int
    is_hidden: bool
    weight: float
    stdin: str | None
    expected_output: str | None
    call_expr: str | None
    expected_value: str | None


class TestsReplace(BaseModel):
    tests: list[TestCaseIn] = Field(default_factory=list, max_length=200)


class AssignmentRead(ORMModel):
    id: int
    material_id: int
    specialty_code: SpecialtyCode
    task_kind: TaskKind
    language: CodeLanguage | None
    statement: str
    starter_code: str | None
    document_type: DocType | None
    max_score: float
    time_limit_ms: int
    memory_limit_mb: int
    deadline: datetime | None
    tests: list[TestCaseRead]
