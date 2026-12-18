"""Публичные справочники: выбор профиля и список групп. Авторизации нет."""

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.deps import DbSession
from app.core.errors import AppError
from app.models import User
from app.models.enums import SpecialtyCode, UserRole
from app.schemas.people import GroupRead, ProfileRead
from app.services.people import groups_with_counts

router = APIRouter(tags=["public"])


@router.get("/profiles", response_model=list[ProfileRead])
def list_profiles(
    db: DbSession,
    role: UserRole | None = None,
    specialty: SpecialtyCode | None = None,
    group_id: int | None = None,
) -> list[User]:
    stmt = select(User).options(selectinload(User.group)).order_by(User.role, User.full_name)
    if role is not None:
        stmt = stmt.where(User.role == role)
    if specialty is not None:
        stmt = stmt.where(User.specialty_code == specialty)
    if group_id is not None:
        stmt = stmt.where(User.group_id == group_id)
    return list(db.scalars(stmt))


@router.get("/profiles/{profile_id}", response_model=ProfileRead)
def get_profile_by_id(profile_id: int, db: DbSession) -> User:
    user = db.scalar(select(User).where(User.id == profile_id).options(selectinload(User.group)))
    if user is None:
        raise AppError(404, "NOT_FOUND", f"Профиль не найден: id={profile_id}")
    return user


@router.get("/groups", response_model=list[GroupRead])
def list_groups(db: DbSession, specialty: SpecialtyCode | None = None) -> list[GroupRead]:
    return groups_with_counts(db, specialty)
