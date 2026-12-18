from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

from app.models.enums import CodeLanguage, DocType, SubmissionStatus
from app.schemas.common import ORMModel
from app.schemas.people import StudentBrief


class SubmissionListItem(BaseModel):
    id: int
    attempt_no: int
    status: SubmissionStatus
    language: CodeLanguage | None
    submitted_at: datetime
    checked_at: datetime | None
    student: StudentBrief
    has_document: bool
    verdict: str | None
    grade: float | None


class DocumentBrief(ORMModel):
    id: int
    doc_type: DocType
    title: str
    data: dict[str, Any]
    last_check: dict[str, Any] | None
    is_submitted: bool


class GradeIn(BaseModel):
    score: float = Field(ge=0, le=999)
    feedback: str | None = Field(default=None, max_length=5000)


class GradeRead(ORMModel):
    id: int
    assignment_id: int
    student_id: int
    submission_id: int | None
    score: float
    feedback: str | None
    graded_by: int | None
    graded_at: datetime


class AttemptBrief(BaseModel):
    id: int
    attempt_no: int
    status: SubmissionStatus
    submitted_at: datetime
    verdict: str | None


class SubmissionDetail(BaseModel):
    id: int
    assignment_id: int
    assignment_title: str
    student: StudentBrief
    attempt_no: int
    status: SubmissionStatus
    language: CodeLanguage | None
    source_code: str | None
    document: DocumentBrief | None
    check_report: dict[str, Any] | None
    submitted_at: datetime
    checked_at: datetime | None
    grade: GradeRead | None
    attempts: list[AttemptBrief]
