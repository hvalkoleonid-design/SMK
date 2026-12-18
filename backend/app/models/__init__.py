"""Регистрация всех моделей: импорт нужен Alembic и mapper-конфигурации SQLAlchemy."""

from app.db.base import Base
from app.models.content import Assignment, AssignmentTest, Material
from app.models.grading import Document, Grade, Submission
from app.models.journal import Attendance, Lesson
from app.models.people import Group, User

__all__ = [
    "Assignment",
    "AssignmentTest",
    "Attendance",
    "Base",
    "Document",
    "Grade",
    "Group",
    "Lesson",
    "Material",
    "Submission",
    "User",
]
