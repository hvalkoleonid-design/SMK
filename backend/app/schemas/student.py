from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models.enums import (
    AttendanceStatus,
    CodeLanguage,
    DocType,
    SpecialtyCode,
    SubmissionStatus,
    TaskKind,
)
from app.schemas.common import ORMModel


class StudentTestView(ORMModel):
    """Видимый студенту тест. Скрытые тесты в ответ не попадают."""

    id: int
    position: int
    stdin: str | None
    expected_output: str | None
    call_expr: str | None
    expected_value: str | None
    weight: float


class MyStatus(BaseModel):
    status: Literal["none", "submitted", "graded"]
    attempts: int
    last_verdict: str | None
    score: float | None
    feedback: str | None


class StudentAssignmentRead(BaseModel):
    id: int
    material_id: int
    material_title: str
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
    visible_tests: list[StudentTestView]
    hidden_tests_count: int
    my_status: MyStatus


class SubmitIn(BaseModel):
    """Для 09.02.07 — язык и код; для 38.02.01 — id документа студента."""

    language: CodeLanguage | None = None
    source_code: str | None = Field(default=None, max_length=65_536)
    document_id: int | None = None


class SubmitDocumentIn(BaseModel):
    assignment_id: int | None = None


class SubmissionView(BaseModel):
    id: int
    assignment_id: int
    attempt_no: int
    status: SubmissionStatus
    language: CodeLanguage | None
    document_id: int | None
    submitted_at: datetime
    checked_at: datetime | None
    verdict: str | None
    grade: float | None
    feedback: str | None


class SubmissionDetailView(SubmissionView):
    source_code: str | None
    check_report: dict[str, Any] | None


class GradeItem(BaseModel):
    assignment_id: int
    assignment_title: str
    max_score: float
    status: Literal["graded", "submitted", "none"]
    score: float | None
    feedback: str | None
    graded_at: datetime | None


class AttendanceItem(BaseModel):
    lesson_id: int
    lesson_date: date
    topic: str | None
    status: AttendanceStatus | None


class MyAttendance(BaseModel):
    items: list[AttendanceItem]
    attended: int
    total_lessons: int
    attendance_percent: float | None
