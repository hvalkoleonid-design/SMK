"""Вспомогательные функции для создания данных напрямую через ORM."""

from app.db.session import SessionLocal
from app.models import Group, User
from app.models.enums import SpecialtyCode, UserRole


def make_group(name: str = "ИС-21", specialty: SpecialtyCode = SpecialtyCode.IS_09, course: int = 2) -> int:
    with SessionLocal() as db:
        group = Group(name=name, specialty_code=specialty, course=course)
        db.add(group)
        db.commit()
        return group.id


def make_user(
    role: UserRole,
    full_name: str,
    specialty: SpecialtyCode | None = None,
    group_id: int | None = None,
) -> int:
    with SessionLocal() as db:
        user = User(role=role, full_name=full_name, specialty_code=specialty, group_id=group_id)
        db.add(user)
        db.commit()
        return user.id
