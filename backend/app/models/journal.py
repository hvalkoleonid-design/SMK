from datetime import date

from sqlalchemy import BigInteger, Date, ForeignKey, Identity, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import AttendanceStatus, AttendanceStatusType
from app.models.people import Group, User


class Lesson(Base):
    __tablename__ = "lessons"
    __table_args__ = (UniqueConstraint("group_id", "lesson_date", "topic", name="uq_lessons_group_date_topic"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True)
    lesson_date: Mapped[date] = mapped_column(Date)
    topic: Mapped[str | None] = mapped_column(String(200))

    group: Mapped[Group] = relationship()
    attendance: Mapped[list["Attendance"]] = relationship(
        back_populates="lesson", cascade="all, delete-orphan", passive_deletes=True
    )


class Attendance(Base):
    __tablename__ = "attendance"
    __table_args__ = (UniqueConstraint("lesson_id", "student_id", name="uq_attendance_lesson_student"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    status: Mapped[AttendanceStatus] = mapped_column(AttendanceStatusType)

    lesson: Mapped[Lesson] = relationship(back_populates="attendance")
    student: Mapped[User] = relationship()
