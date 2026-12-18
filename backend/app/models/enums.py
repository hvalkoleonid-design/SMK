"""Перечисления домена. Значения совпадают с ENUM-типами PostgreSQL из docs/ARCHITECTURE.md."""

import enum

from sqlalchemy import Enum as SAEnum


class UserRole(str, enum.Enum):
    TEACHER = "teacher"
    STUDENT = "student"


class SpecialtyCode(str, enum.Enum):
    IS_09 = "09.02.07"  # Информационные системы и программирование
    ECON_38 = "38.02.01"  # Экономика и бухгалтерский учет


SPECIALTY_TITLES: dict[str, str] = {
    "09.02.07": "Информационные системы и программирование",
    "38.02.01": "Экономика и бухгалтерский учет",
}


class MaterialKind(str, enum.Enum):
    LECTURE = "lecture"
    VIDEO = "video"
    PRACTICE = "practice"


class TaskKind(str, enum.Enum):
    STDIO = "stdio"  # ввод-вывод (09.02.07)
    UNIT = "unit"  # юнит-тесты (09.02.07)
    STYLE = "style"  # проверка PEP8 (09.02.07, Python)
    DOCUMENT = "document"  # конструктор документов (38.02.01)


class CodeLanguage(str, enum.Enum):
    PYTHON = "python"
    CPP = "cpp"
    JAVASCRIPT = "javascript"


class DocType(str, enum.Enum):
    BALANCE = "balance"
    INVOICE = "invoice"
    PAYMENT_ORDER = "payment_order"
    PAYROLL = "payroll"
    ACT = "act"


class SubmissionStatus(str, enum.Enum):
    PENDING = "pending"
    CHECKED = "checked"
    GRADED = "graded"


class AttendanceStatus(str, enum.Enum):
    PRESENT = "present"
    ABSENT = "absent"
    LATE = "late"
    EXCUSED = "excused"


def _enum_values(enum_cls: type[enum.Enum]) -> list[str]:
    return [member.value for member in enum_cls]


def pg_enum(enum_cls: type[enum.Enum], name: str) -> SAEnum:
    """ENUM PostgreSQL, в БД хранятся строковые значения, а не имена членов."""
    return SAEnum(enum_cls, name=name, values_callable=_enum_values)


# Один объект на тип: его можно переиспользовать в нескольких таблицах.
UserRoleType = pg_enum(UserRole, "user_role")
SpecialtyType = pg_enum(SpecialtyCode, "specialty_code")
MaterialKindType = pg_enum(MaterialKind, "material_kind")
TaskKindType = pg_enum(TaskKind, "task_kind")
CodeLanguageType = pg_enum(CodeLanguage, "code_language")
DocTypeType = pg_enum(DocType, "doc_type")
SubmissionStatusType = pg_enum(SubmissionStatus, "submission_status")
AttendanceStatusType = pg_enum(AttendanceStatus, "attendance_status")
