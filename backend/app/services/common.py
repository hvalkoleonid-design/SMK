from typing import TypeVar

from sqlalchemy.orm import Session

from app.core.errors import AppError

T = TypeVar("T")


def get_or_404(db: Session, model: type[T], obj_id: int, label: str) -> T:
    obj = db.get(model, obj_id)
    if obj is None:
        raise AppError(404, "NOT_FOUND", f"{label} не найден(а): id={obj_id}")
    return obj
