"""Видимость материалов и заданий для студента.

Студент видит опубликованные материалы своей специальности, которые либо общие
(group_id IS NULL), либо назначены его группе. Чужие материалы возвращаются как 404,
а не 403, чтобы не раскрывать их существование.
"""

from typing import Any

from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import AppError
from app.models import Assignment, Document, Material, User


def _visibility(student: User) -> list[Any]:
    conditions: list[Any] = [
        Material.is_published.is_(True),
        Material.specialty_code == student.specialty_code,
    ]
    if student.group_id is None:
        conditions.append(Material.group_id.is_(None))
    else:
        conditions.append(or_(Material.group_id.is_(None), Material.group_id == student.group_id))
    return conditions


def visible_materials_stmt(student: User) -> Select[tuple[Material]]:
    return select(Material).where(*_visibility(student))


def visible_assignments_stmt(student: User) -> Select[tuple[Assignment]]:
    return (
        select(Assignment)
        .join(Material, Assignment.material_id == Material.id)
        .where(*_visibility(student), Assignment.specialty_code == student.specialty_code)
    )


def get_visible_material(db: Session, material_id: int, student: User) -> Material:
    stmt = visible_materials_stmt(student).where(Material.id == material_id).options(selectinload(Material.assignment))
    material = db.scalar(stmt)
    if material is None:
        raise AppError(404, "NOT_FOUND", f"Материал не найден: id={material_id}")
    return material


def get_visible_assignment(db: Session, assignment_id: int, student: User) -> Assignment:
    stmt = (
        visible_assignments_stmt(student)
        .where(Assignment.id == assignment_id)
        .options(selectinload(Assignment.tests), selectinload(Assignment.material))
    )
    assignment = db.scalar(stmt)
    if assignment is None:
        raise AppError(404, "NOT_FOUND", f"Задание не найдено: id={assignment_id}")
    return assignment


def get_own_document(db: Session, document_id: int, student: User) -> Document:
    document = db.scalar(select(Document).where(Document.id == document_id, Document.student_id == student.id))
    if document is None:
        raise AppError(404, "NOT_FOUND", f"Документ не найден: id={document_id}")
    return document
