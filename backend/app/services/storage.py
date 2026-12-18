"""Хранение файлов (PDF-лекции). В БД сохраняется относительный путь внутри UPLOAD_DIR."""

import uuid
from pathlib import Path

from fastapi import UploadFile

from app.core.config import settings
from app.core.errors import AppError

PDF_MAGIC = b"%PDF-"


def _root() -> Path:
    root = settings.upload_dir.resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _safe_path(relative: str) -> Path:
    """Путь внутри UPLOAD_DIR. Защита от выхода за пределы каталога (..)."""
    root = _root()
    candidate = (root / relative).resolve()
    if root not in candidate.parents:
        raise AppError(404, "NOT_FOUND", "Файл не найден")
    return candidate


def save_material_pdf(upload: UploadFile, material_id: int) -> tuple[str, str, str]:
    """Сохраняет PDF. Возвращает (относительный путь, исходное имя, MIME-тип)."""
    limit = settings.max_upload_mb * 1024 * 1024
    content = upload.file.read(limit + 1)
    if len(content) > limit:
        raise AppError(413, "FILE_TOO_LARGE", f"Файл больше {settings.max_upload_mb} МБ")
    if not content.startswith(PDF_MAGIC):
        raise AppError(422, "INVALID_FILE", "Ожидается PDF-файл")

    relative = f"materials/{material_id}/{uuid.uuid4().hex}.pdf"
    destination = _safe_path(relative)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(content)

    original_name = Path(upload.filename or "material.pdf").name
    return relative, original_name, "application/pdf"


def absolute_path(relative: str) -> Path:
    path = _safe_path(relative)
    if not path.is_file():
        raise AppError(404, "NOT_FOUND", "Файл не найден на диске")
    return path


def delete_stored_file(relative: str | None) -> None:
    if not relative:
        return
    path = _safe_path(relative)
    if path.is_file():
        path.unlink()
