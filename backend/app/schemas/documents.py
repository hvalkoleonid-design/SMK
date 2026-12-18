from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models.enums import DocType
from app.schemas.common import ORMModel


class DocumentIn(BaseModel):
    doc_type: DocType
    title: str = Field(min_length=1, max_length=200)
    data: dict[str, Any] = Field(default_factory=dict)
    assignment_id: int | None = None


class DocumentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    data: dict[str, Any] | None = None


class DocumentRead(ORMModel):
    id: int
    student_id: int
    assignment_id: int | None
    doc_type: DocType
    title: str
    data: dict[str, Any]
    last_check: dict[str, Any] | None
    last_checked_at: datetime | None
    is_submitted: bool
    created_at: datetime
    updated_at: datetime


class ValidateIn(BaseModel):
    doc_type: DocType
    data: dict[str, Any] = Field(default_factory=dict)


class IssueOut(BaseModel):
    field: str
    code: str
    severity: Literal["error", "warning"]
    message: str


class ValidationResult(BaseModel):
    valid: bool
    errors_count: int
    warnings_count: int
    issues: list[IssueOut]


class TemplateColumn(BaseModel):
    key: str
    label: str
    type: str


class TemplateField(BaseModel):
    key: str
    label: str
    type: str
    required: bool
    hint: str | None
    columns: list[TemplateColumn]


class TemplateSection(BaseModel):
    title: str
    fields: list[TemplateField]


class TemplateRead(BaseModel):
    doc_type: DocType
    title: str
    description: str
    sections: list[TemplateSection]
