from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Identity, SmallInteger, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import SpecialtyCode, SpecialtyType, UserRole, UserRoleType


class Group(Base):
    __tablename__ = "groups"
    __table_args__ = (CheckConstraint("course BETWEEN 1 AND 4", name="groups_course_range"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    name: Mapped[str] = mapped_column(String(50), unique=True)
    specialty_code: Mapped[SpecialtyCode] = mapped_column(SpecialtyType)
    course: Mapped[int] = mapped_column(SmallInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    students: Mapped[list["User"]] = relationship(back_populates="group")


class User(Base):
    """Преподаватели и студенты. Паролей и токенов нет: профиль выбирается из справочника."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "(role = 'teacher' AND specialty_code IS NULL AND group_id IS NULL) "
            "OR (role = 'student' AND specialty_code IS NOT NULL)",
            name="users_role_shape",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    role: Mapped[UserRole] = mapped_column(UserRoleType)
    full_name: Mapped[str] = mapped_column(String(150))
    specialty_code: Mapped[SpecialtyCode | None] = mapped_column(SpecialtyType, nullable=True)
    group_id: Mapped[int | None] = mapped_column(ForeignKey("groups.id", ondelete="SET NULL"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    group: Mapped[Group | None] = relationship(back_populates="students")

    @property
    def group_name(self) -> str | None:
        return self.group.name if self.group else None
