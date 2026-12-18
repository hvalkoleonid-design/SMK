from fastapi import APIRouter, File, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.deps import DbSession
from app.core.errors import AppError
from app.models import Group, User
from app.models.enums import SpecialtyCode, UserRole
from app.schemas.people import ImportResult, ImportRowError, StudentIn, StudentRead, StudentUpdate
from app.services.common import get_or_404
from app.services.csv_io import decode_text, parse_csv
from app.services.people import ensure_group_specialty

router = APIRouter(prefix="/students", tags=["teacher: students"])

MAX_IMPORT_BYTES = 1024 * 1024
STUDENT_NON_NULLABLE = ("full_name", "group_id")
IMPORT_HEADER_HINTS = ("фио", "full_name", "name")


def _load_student(db: DbSession, student_id: int) -> User:
    student = db.scalar(select(User).where(User.id == student_id).options(selectinload(User.group)))
    if student is None or student.role != UserRole.STUDENT:
        raise AppError(404, "NOT_FOUND", f"Студент не найден: id={student_id}")
    return student


@router.get("", response_model=list[StudentRead])
def list_students(
    db: DbSession,
    group_id: int | None = None,
    specialty: SpecialtyCode | None = None,
) -> list[User]:
    stmt = select(User).where(User.role == UserRole.STUDENT).options(selectinload(User.group))
    if group_id is not None:
        stmt = stmt.where(User.group_id == group_id)
    if specialty is not None:
        stmt = stmt.where(User.specialty_code == specialty)
    return list(db.scalars(stmt.order_by(User.full_name)))


@router.post("", response_model=StudentRead, status_code=201)
def create_student(payload: StudentIn, db: DbSession) -> User:
    group = get_or_404(db, Group, payload.group_id, "Группа")
    ensure_group_specialty(group, payload.specialty_code)
    student = User(
        role=UserRole.STUDENT,
        full_name=payload.full_name,
        specialty_code=payload.specialty_code,
        group_id=group.id,
    )
    db.add(student)
    db.commit()
    db.refresh(student)
    return student


@router.post("/import", response_model=ImportResult)
def import_students(db: DbSession, file: UploadFile = File(...)) -> ImportResult:
    """Импорт CSV: ФИО;Специальность;Группа. Строки с ошибками пропускаются и перечисляются в ответе."""
    raw = file.file.read(MAX_IMPORT_BYTES + 1)
    if len(raw) > MAX_IMPORT_BYTES:
        raise AppError(413, "FILE_TOO_LARGE", "Файл импорта больше 1 МБ")

    rows = parse_csv(decode_text(raw))
    groups_by_name = {group.name: group for group in db.scalars(select(Group))}
    created = 0
    errors: list[ImportRowError] = []

    for line_no, row in enumerate(rows, start=1):
        cells = [cell.strip() for cell in row]
        if not any(cells):
            continue
        if line_no == 1 and cells[0].lower().startswith(IMPORT_HEADER_HINTS):
            continue
        if len(cells) < 3:
            errors.append(ImportRowError(line=line_no, message="Ожидается 3 колонки: ФИО;Специальность;Группа"))
            continue

        full_name, specialty_raw, group_name = cells[0], cells[1], cells[2]
        if not 2 <= len(full_name) <= 150:
            errors.append(ImportRowError(line=line_no, message="ФИО должно содержать от 2 до 150 символов"))
            continue
        try:
            specialty = SpecialtyCode(specialty_raw)
        except ValueError:
            errors.append(ImportRowError(line=line_no, message=f"Неизвестная специальность «{specialty_raw}»"))
            continue
        group = groups_by_name.get(group_name)
        if group is None:
            errors.append(ImportRowError(line=line_no, message=f"Группа «{group_name}» не найдена"))
            continue
        if group.specialty_code != specialty:
            errors.append(
                ImportRowError(
                    line=line_no,
                    message=f"Группа «{group_name}» относится к {group.specialty_code.value}, а не к {specialty.value}",
                )
            )
            continue

        db.add(
            User(
                role=UserRole.STUDENT,
                full_name=full_name,
                specialty_code=specialty,
                group_id=group.id,
            )
        )
        created += 1

    db.commit()
    return ImportResult(created=created, errors=errors)


@router.patch("/{student_id}", response_model=StudentRead)
def update_student(student_id: int, payload: StudentUpdate, db: DbSession) -> User:
    student = _load_student(db, student_id)
    data = payload.model_dump(exclude_unset=True)
    for key in STUDENT_NON_NULLABLE:
        if key in data and data[key] is None:
            raise AppError(422, "VALIDATION_ERROR", f"Поле «{key}» не может быть пустым")

    if "group_id" in data:
        group = get_or_404(db, Group, data["group_id"], "Группа")
        ensure_group_specialty(group, student.specialty_code)  # type: ignore[arg-type]
        student.group_id = group.id
    if "full_name" in data:
        student.full_name = data["full_name"]

    db.commit()
    db.refresh(student)
    return student


@router.delete("/{student_id}", status_code=204)
def delete_student(student_id: int, db: DbSession) -> Response:
    student = _load_student(db, student_id)
    db.delete(student)
    db.commit()
    return Response(status_code=204)
