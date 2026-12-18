from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.models.enums import AttendanceStatus, SpecialtyCode, TaskKind
from app.schemas.common import ORMModel


class LessonIn(BaseModel):
    lesson_date: date
    topic: str | None = Field(default=None, max_length=200)


class LessonRead(ORMModel):
    id: int
    group_id: int
    lesson_date: date
    topic: str | None


class AttendanceItem(BaseModel):
    student_id: int
    status: AttendanceStatus


class AttendanceBulk(BaseModel):
    items: list[AttendanceItem] = Field(max_length=500)


class AttendanceRow(BaseModel):
    student_id: int
    full_name: str
    status: AttendanceStatus | None


class AttendanceSheet(BaseModel):
    lesson: LessonRead
    rows: list[AttendanceRow]


class JournalGroup(BaseModel):
    id: int
    name: str
    specialty_code: SpecialtyCode
    course: int


class JournalAssignment(BaseModel):
    id: int
    material_id: int
    title: str
    task_kind: TaskKind
    max_score: float
    deadline: datetime | None


class JournalGrade(BaseModel):
    assignment_id: int
    score: float | None
    status: Literal["graded", "submitted", "none"]
    submission_id: int | None


class JournalStudent(BaseModel):
    id: int
    full_name: str
    grades: list[JournalGrade]
    attended: int
    total_lessons: int
    attendance_percent: float | None


class JournalRead(BaseModel):
    group: JournalGroup
    assignments: list[JournalAssignment]
    students: list[JournalStudent]
