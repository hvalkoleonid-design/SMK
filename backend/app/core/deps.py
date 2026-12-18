"""Зависимости FastAPI: сессия БД, выбор профиля по заголовку X-Profile-Id, провайдер выполнения кода.

Это НЕ аутентификация. Заголовок лишь указывает, какой профиль выбран на фронтенде
(см. docs/ARCHITECTURE.md, раздел 0). Проверка роли нужна, чтобы интерфейсы не смешивались.
"""

from collections.abc import Callable, Iterator
from typing import Annotated

from fastapi import Depends, Header
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.db.session import SessionLocal
from app.models import User
from app.models.enums import SpecialtyCode, UserRole
from app.services.execution.base import ExecutionProvider
from app.services.execution.piston import get_piston_provider


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


DbSession = Annotated[Session, Depends(get_db)]


def get_profile(db: DbSession, x_profile_id: Annotated[int | None, Header()] = None) -> User:
    if x_profile_id is None:
        raise AppError(401, "PROFILE_REQUIRED", "Выберите профиль: передайте заголовок X-Profile-Id")
    user = db.get(User, x_profile_id)
    if user is None:
        raise AppError(401, "PROFILE_NOT_FOUND", "Профиль не найден")
    return user


CurrentProfile = Annotated[User, Depends(get_profile)]


def require_teacher(profile: CurrentProfile) -> User:
    if profile.role != UserRole.TEACHER:
        raise AppError(403, "FORBIDDEN_ROLE", "Раздел доступен только преподавателю")
    return profile


CurrentTeacher = Annotated[User, Depends(require_teacher)]


def require_student(specialty: SpecialtyCode | None = None) -> Callable[[CurrentProfile], User]:
    """Фабрика зависимости: студент, при необходимости — конкретной специальности."""

    def _dependency(profile: CurrentProfile) -> User:
        if profile.role != UserRole.STUDENT:
            raise AppError(403, "FORBIDDEN_ROLE", "Раздел доступен только студентам")
        if specialty is not None and profile.specialty_code != specialty:
            raise AppError(403, "FORBIDDEN_SPECIALTY", f"Раздел доступен только студентам {specialty.value}")
        return profile

    return _dependency


CurrentStudent = Annotated[User, Depends(require_student())]


def get_execution_provider() -> ExecutionProvider:
    """Провайдер выполнения кода. В тестах подменяется через app.dependency_overrides."""
    return get_piston_provider()


ExecutionDep = Annotated[ExecutionProvider, Depends(get_execution_provider)]
