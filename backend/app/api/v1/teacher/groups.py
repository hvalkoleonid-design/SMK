from fastapi import APIRouter, Response
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.deps import DbSession
from app.core.errors import AppError
from app.models import Group, User
from app.models.enums import SpecialtyCode, UserRole
from app.schemas.people import GroupIn, GroupRead, GroupUpdate, StudentRead
from app.services.common import get_or_404
from app.services.people import group_read, groups_with_counts, students_count

router = APIRouter(prefix="/groups", tags=["teacher: groups"])


@router.get("", response_model=list[GroupRead])
def list_groups(db: DbSession, specialty: SpecialtyCode | None = None) -> list[GroupRead]:
    return groups_with_counts(db, specialty)


@router.post("", response_model=GroupRead, status_code=201)
def create_group(payload: GroupIn, db: DbSession) -> GroupRead:
    if db.scalar(select(Group.id).where(Group.name == payload.name)) is not None:
        raise AppError(409, "GROUP_EXISTS", f"Группа «{payload.name}» уже существует")
    group = Group(name=payload.name, specialty_code=payload.specialty_code, course=payload.course)
    db.add(group)
    db.commit()
    db.refresh(group)
    return group_read(group, 0)


@router.patch("/{group_id}", response_model=GroupRead)
def update_group(group_id: int, payload: GroupUpdate, db: DbSession) -> GroupRead:
    group = get_or_404(db, Group, group_id, "Группа")
    data = payload.model_dump(exclude_unset=True)
    for key in ("name", "specialty_code", "course"):
        if key in data and data[key] is None:
            raise AppError(422, "VALIDATION_ERROR", f"Поле «{key}» не может быть пустым")

    if "name" in data and data["name"] != group.name:
        if db.scalar(select(Group.id).where(Group.name == data["name"])) is not None:
            raise AppError(409, "GROUP_EXISTS", f"Группа «{data['name']}» уже существует")

    if "specialty_code" in data and data["specialty_code"] != group.specialty_code:
        if students_count(db, group.id) > 0:
            raise AppError(409, "GROUP_HAS_STUDENTS", "Нельзя сменить специальность группы, в которой есть студенты")

    for key, value in data.items():
        setattr(group, key, value)
    db.commit()
    db.refresh(group)
    return group_read(group, students_count(db, group.id))


@router.delete("/{group_id}", status_code=204)
def delete_group(group_id: int, db: DbSession) -> Response:
    group = get_or_404(db, Group, group_id, "Группа")
    if students_count(db, group.id) > 0:
        raise AppError(409, "GROUP_HAS_STUDENTS", "В группе есть студенты. Сначала переведите или удалите их")
    db.delete(group)
    db.commit()
    return Response(status_code=204)


@router.get("/{group_id}/students", response_model=list[StudentRead])
def list_group_students(group_id: int, db: DbSession) -> list[User]:
    group = get_or_404(db, Group, group_id, "Группа")
    stmt = (
        select(User)
        .where(User.role == UserRole.STUDENT, User.group_id == group.id)
        .options(selectinload(User.group))
        .order_by(User.full_name)
    )
    return list(db.scalars(stmt))
