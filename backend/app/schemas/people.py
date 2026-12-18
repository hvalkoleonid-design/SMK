from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from app.models.enums import SpecialtyCode, UserRole
from app.schemas.common import ORMModel

PersonName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=150)]
GroupName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
Course = Annotated[int, Field(ge=1, le=4)]


class GroupIn(BaseModel):
    name: GroupName
    specialty_code: SpecialtyCode
    course: Course


class GroupUpdate(BaseModel):
    name: GroupName | None = None
    specialty_code: SpecialtyCode | None = None
    course: Course | None = None


class GroupRead(ORMModel):
    id: int
    name: str
    specialty_code: SpecialtyCode
    course: int
    students_count: int = 0


class StudentIn(BaseModel):
    full_name: PersonName
    specialty_code: SpecialtyCode
    group_id: int


class StudentUpdate(BaseModel):
    full_name: PersonName | None = None
    group_id: int | None = None


class StudentRead(ORMModel):
    id: int
    full_name: str
    specialty_code: SpecialtyCode | None
    group_id: int | None
    group_name: str | None


class StudentBrief(ORMModel):
    id: int
    full_name: str
    group_name: str | None


class ProfileRead(ORMModel):
    id: int
    role: UserRole
    full_name: str
    specialty_code: SpecialtyCode | None
    group_id: int | None
    group_name: str | None


class ImportRowError(BaseModel):
    line: int
    message: str


class ImportResult(BaseModel):
    created: int
    errors: list[ImportRowError]
