from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Response
from sqlalchemy import select

from app.core.deps import CurrentStudent, DbSession
from app.core.errors import AppError
from app.models import Document
from app.models.enums import DocType, TaskKind
from app.schemas.documents import DocumentIn, DocumentRead, DocumentUpdate, ValidationResult
from app.schemas.student import SubmissionView, SubmitDocumentIn
from app.services.access import get_own_document, get_visible_assignment
from app.services.submissions import submit_document, to_view
from app.services.validation.registry import validate_document

router = APIRouter(prefix="/documents", tags=["student: documents"])


@router.get("", response_model=list[DocumentRead])
def list_my_documents(db: DbSession, student: CurrentStudent, doc_type: DocType | None = None) -> list[Document]:
    stmt = select(Document).where(Document.student_id == student.id)
    if doc_type is not None:
        stmt = stmt.where(Document.doc_type == doc_type)
    return list(db.scalars(stmt.order_by(Document.updated_at.desc(), Document.id.desc())))


@router.post("", response_model=DocumentRead, status_code=201)
def create_document(payload: DocumentIn, db: DbSession, student: CurrentStudent) -> Document:
    assignment_id: int | None = None
    if payload.assignment_id is not None:
        assignment = get_visible_assignment(db, payload.assignment_id, student)
        if assignment.task_kind != TaskKind.DOCUMENT or assignment.document_type != payload.doc_type:
            raise AppError(422, "DOCUMENT_TYPE_MISMATCH", "Тип документа не совпадает с заданием")
        assignment_id = assignment.id

    document = Document(
        student_id=student.id,
        assignment_id=assignment_id,
        doc_type=payload.doc_type,
        title=payload.title,
        data=payload.data,
    )
    db.add(document)
    db.commit()
    db.refresh(document)
    return document


@router.get("/{document_id}", response_model=DocumentRead)
def get_my_document(document_id: int, db: DbSession, student: CurrentStudent) -> Document:
    return get_own_document(db, document_id, student)


@router.put("/{document_id}", response_model=DocumentRead)
def update_my_document(
    document_id: int,
    payload: DocumentUpdate,
    db: DbSession,
    student: CurrentStudent,
) -> Document:
    document = get_own_document(db, document_id, student)
    if payload.title is not None:
        document.title = payload.title
    if payload.data is not None:
        document.data = payload.data
    db.commit()
    db.refresh(document)
    return document


@router.delete("/{document_id}", status_code=204)
def delete_my_document(document_id: int, db: DbSession, student: CurrentStudent) -> Response:
    document = get_own_document(db, document_id, student)
    db.delete(document)
    db.commit()
    return Response(status_code=204)


@router.post("/{document_id}/check", response_model=ValidationResult)
def check_my_document(document_id: int, db: DbSession, student: CurrentStudent) -> dict[str, Any]:
    """«Проверить» с сохранением отчёта: студент видит подсвеченные ошибки после перезагрузки."""
    document = get_own_document(db, document_id, student)
    result = validate_document(document.doc_type, document.data)
    now = datetime.now(timezone.utc)
    document.last_check = {**result, "checked_at": now.isoformat()}
    document.last_checked_at = now
    db.commit()
    return result


@router.post("/{document_id}/submit", response_model=SubmissionView, status_code=201)
def submit_my_document(
    document_id: int,
    payload: SubmitDocumentIn,
    db: DbSession,
    student: CurrentStudent,
) -> SubmissionView:
    document = get_own_document(db, document_id, student)
    assignment_id = payload.assignment_id or document.assignment_id
    if assignment_id is None:
        raise AppError(422, "VALIDATION_ERROR", "Укажите задание, к которому относится документ")
    assignment = get_visible_assignment(db, assignment_id, student)
    submission = submit_document(db, document, assignment, student)
    return to_view(db, submission)
