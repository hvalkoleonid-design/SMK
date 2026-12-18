from fastapi import APIRouter
from fastapi.responses import FileResponse
from sqlalchemy.orm import selectinload

from app.core.deps import CurrentStudent, DbSession
from app.core.errors import AppError
from app.models import Material
from app.models.enums import MaterialKind
from app.schemas.content import MaterialRead
from app.services.access import get_visible_material, visible_materials_stmt
from app.services.storage import absolute_path

router = APIRouter(prefix="/materials", tags=["student: materials"])


@router.get("", response_model=list[MaterialRead])
def list_my_materials(
    db: DbSession,
    student: CurrentStudent,
    kind: MaterialKind | None = None,
) -> list[Material]:
    stmt = visible_materials_stmt(student).options(selectinload(Material.assignment))
    if kind is not None:
        stmt = stmt.where(Material.kind == kind)
    return list(db.scalars(stmt.order_by(Material.created_at.desc(), Material.id.desc())))


@router.get("/{material_id}", response_model=MaterialRead)
def get_my_material(material_id: int, db: DbSession, student: CurrentStudent) -> Material:
    return get_visible_material(db, material_id, student)


@router.get("/{material_id}/file")
def download_my_material_file(material_id: int, db: DbSession, student: CurrentStudent) -> FileResponse:
    material = get_visible_material(db, material_id, student)
    if not material.file_path:
        raise AppError(404, "NOT_FOUND", "У материала нет прикреплённого файла")
    return FileResponse(
        absolute_path(material.file_path),
        media_type=material.mime_type or "application/pdf",
        filename=material.file_name or "material.pdf",
    )
