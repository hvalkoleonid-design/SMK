from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Group, User
from app.models.enums import SpecialtyCode, UserRole
from app.schemas.people import GroupRead


def group_read(group: Group, students_count: int) -> GroupRead:
    return GroupRead(
        id=group.id,
        name=group.name,
        specialty_code=group.specialty_code,
        course=group.course,
        students_count=students_count,
    )


def students_count(db: Session, group_id: int) -> int:
    total = db.scalar(
        select(func.count(User.id)).where(User.role == UserRole.STUDENT, User.group_id == group_id)
    )
    return int(total or 0)


def groups_with_counts(db: Session, specialty: SpecialtyCode | None = None) -> list[GroupRead]:
    counts = dict(
        db.execute(
            select(User.group_id, func.count(User.id))
            .where(User.role == UserRole.STUDENT, User.group_id.is_not(None))
            .group_by(User.group_id)
        ).all()
    )
    stmt = select(Group).order_by(Group.name)
    if specialty is not None:
        stmt = stmt.where(Group.specialty_code == specialty)
    return [group_read(group, counts.get(group.id, 0)) for group in db.scalars(stmt)]


def ensure_group_specialty(group: Group, specialty: SpecialtyCode) -> None:
    if group.specialty_code != specialty:
        raise AppError(
            422,
            "SPECIALTY_MISMATCH",
            f"Группа «{group.name}» относится к {group.specialty_code.value}, а не к {specialty.value}",
        )
