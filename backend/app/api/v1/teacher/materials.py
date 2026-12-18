from fastapi import APIRouter, File, Response, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import Select, select
from sqlalchemy.orm import selectinload

from app.core.deps import CurrentTeacher, DbSession
from app.core.errors import AppError
from app.models import Group, Material
from app.models.enums import MaterialKind, SpecialtyCode
from app.schemas.content import MaterialIn, MaterialRead, MaterialUpdate
from app.services.common import get_or_404
from app.services.people import ensure_group_specialty
from app.services.rules import check_material_fields
from app.services.storage import absolute_path, delete_stored_file, save_material_pdf

router = APIRouter(prefix="/materials", tags=["teacher: materials"])

NON_NULLABLE_FIELDS = ("kind", "title", "specialty_code", "is_published")


def _with_relations(stmt: Select[tuple[Material]]) -> Select[tuple[Material]]:
    return stmt.options(selectinload(Material.assignment))


@router.get("", response_model=list[MaterialRead])
def list_materials(
    db: DbSession,
    specialty: SpecialtyCode | None = None,
    group_id: int | None = None,
    kind: MaterialKind | None = None,
) -> list[Material]:
    stmt = _with_relations(select(Material))
    if specialty is not None:
        stmt = stmt.where(Material.specialty_code == specialty)
    if group_id is not None:
        stmt = stmt.where(Material.group_id == group_id)
    if kind is not None:
        stmt = stmt.where(Material.kind == kind)
    return list(db.scalars(stmt.order_by(Material.created_at.desc(), Material.id.desc())))


@router.post("", response_model=MaterialRead, status_code=201)
def create_material(payload: MaterialIn, db: DbSession, teacher: CurrentTeacher) -> Material:
    check_material_fields(payload.kind, payload.text_content, payload.video_url)
    if payload.group_id is not None:
        ensure_group_specialty(get_or_404(db, Group, payload.group_id, "Группа"), payload.specialty_code)

    material = Material(**payload.model_dump(), created_by=teacher.id)
    db.add(material)
    db.commit()
    db.refresh(material)
    return material


@router.get("/{material_id}", response_model=MaterialRead)
def get_material(material_id: int, db: DbSession) -> Material:
    material = db.scalar(_with_relations(select(Material).where(Material.id == material_id)))
    if material is None:
        raise AppError(404, "NOT_FOUND", f"Материал не найден: id={material_id}")
    return material


@router.patch("/{material_id}", response_model=MaterialRead)
def update_material(material_id: int, payload: MaterialUpdate, db: DbSession) -> Material:
    material = get_or_404(db, Material, material_id, "Материал")
    data = payload.model_dump(exclude_unset=True)
    for key in NON_NULLABLE_FIELDS:
        if key in data and data[key] is None:
            raise AppError(422, "VALIDATION_ERROR", f"Поле «{key}» не может быть пустым")

    for key, value in data.items():
        setattr(material, key, value)

    # Проверяем итоговое состояние, а не только присланные поля.
    check_material_fields(material.kind, material.text_content, material.video_url)
    if material.group_id is not None:
        group = get_or_404(db, Group, material.group_id, "Группа")
        ensure_group_specialty(group, material.specialty_code)

    db.commit()
    db.refresh(material)
    return material


@router.delete("/{material_id}", status_code=204)
def delete_material(material_id: int, db: DbSession) -> Response:
    material = get_or_404(db, Material, material_id, "Материал")
    stored_file = material.file_path
    db.delete(material)
    db.commit()
    delete_stored_file(stored_file)
    return Response(status_code=204)


@router.post("/{material_id}/file", response_model=MaterialRead)
def upload_material_file(material_id: int, db: DbSession, file: UploadFile = File(...)) -> Material:
    material = get_or_404(db, Material, material_id, "Материал")
    if material.kind == MaterialKind.VIDEO:
        raise AppError(422, "MATERIAL_RULE", "К видео-материалу нельзя прикрепить PDF")

    previous_file = material.file_path
    relative, original_name, mime_type = save_material_pdf(file, material.id)
    material.file_path = relative
    material.file_name = original_name
    material.mime_type = mime_type
    db.commit()
    db.refresh(material)
    delete_stored_file(previous_file)
    return material


@router.get("/{material_id}/file")
def download_material_file(material_id: int, db: DbSession) -> FileResponse:
    material = get_or_404(db, Material, material_id, "Материал")
    if not material.file_path:
        raise AppError(404, "NOT_FOUND", "У материала нет прикреплённого файла")
    return FileResponse(
        absolute_path(material.file_path),
        media_type=material.mime_type or "application/pdf",
        filename=material.file_name or "material.pdf",
    )
