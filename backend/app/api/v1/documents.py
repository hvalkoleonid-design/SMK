"""Конструктор документов 38.02.01: шаблоны форм и проверка без сохранения."""

from typing import Any

from fastapi import APIRouter, Depends

from app.core.errors import AppError
from app.core.deps import require_student
from app.models.enums import DocType, SpecialtyCode
from app.schemas.documents import TemplateRead, ValidateIn, ValidationResult
from app.services.validation.registry import validate_document
from app.services.validation.templates import TEMPLATES

router = APIRouter(
    prefix="/documents",
    tags=["student: documents"],
    dependencies=[Depends(require_student(SpecialtyCode.ECON_38))],
)


@router.get("/templates", response_model=list[TemplateRead])
def list_templates() -> list[dict[str, Any]]:
    return list(TEMPLATES.values())


@router.get("/templates/{doc_type}", response_model=TemplateRead)
def get_template(doc_type: DocType) -> dict[str, Any]:
    template = TEMPLATES.get(doc_type)
    if template is None:
        raise AppError(404, "NOT_FOUND", f"Шаблон не найден: {doc_type.value}")
    return template


@router.post("/validate", response_model=ValidationResult)
def validate(payload: ValidateIn) -> dict[str, Any]:
    """«Проверить» без сохранения: возвращает замечания с путями полей для подсветки."""
    return validate_document(payload.doc_type, payload.data)
