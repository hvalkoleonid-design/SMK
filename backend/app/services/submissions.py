"""Отправка решений студента: попытки, статус, отправка документов на автопроверку."""

from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Assignment, Document, Grade, Submission, User
from app.models.enums import SubmissionStatus, TaskKind
from app.schemas.student import MyStatus, SubmissionView
from app.services.validation.registry import validate_document


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def verdict_of(submission: Submission) -> str | None:
    verdict = (submission.check_report or {}).get("verdict")
    return verdict if isinstance(verdict, str) else None


def grade_for(db: Session, assignment_id: int, student_id: int) -> Grade | None:
    return db.scalar(select(Grade).where(Grade.assignment_id == assignment_id, Grade.student_id == student_id))


def next_attempt_no(db: Session, assignment_id: int, student_id: int) -> int:
    current = db.scalar(
        select(func.max(Submission.attempt_no)).where(
            Submission.assignment_id == assignment_id,
            Submission.student_id == student_id,
        )
    )
    return (current or 0) + 1


def to_view(db: Session, submission: Submission) -> SubmissionView:
    grade = grade_for(db, submission.assignment_id, submission.student_id)
    return SubmissionView(
        id=submission.id,
        assignment_id=submission.assignment_id,
        attempt_no=submission.attempt_no,
        status=submission.status,
        language=submission.language,
        document_id=submission.document_id,
        submitted_at=submission.submitted_at,
        checked_at=submission.checked_at,
        verdict=verdict_of(submission),
        grade=float(grade.score) if grade else None,
        feedback=grade.feedback if grade else None,
    )


def my_status(db: Session, assignment_id: int, student_id: int) -> MyStatus:
    submissions = list(
        db.scalars(
            select(Submission)
            .where(Submission.assignment_id == assignment_id, Submission.student_id == student_id)
            .order_by(Submission.attempt_no.desc())
        )
    )
    grade = grade_for(db, assignment_id, student_id)
    if grade is not None:
        status = "graded"
    elif submissions:
        status = "submitted"
    else:
        status = "none"
    return MyStatus(
        status=status,
        attempts=len(submissions),
        last_verdict=verdict_of(submissions[0]) if submissions else None,
        score=float(grade.score) if grade else None,
        feedback=grade.feedback if grade else None,
    )


def submit_document(db: Session, document: Document, assignment: Assignment, student: User) -> Submission:
    """Проверяет документ и создаёт попытку. Документ с ошибками не отправляется (422 с деталями)."""
    if assignment.task_kind != TaskKind.DOCUMENT or assignment.document_type != document.doc_type:
        raise AppError(422, "DOCUMENT_TYPE_MISMATCH", "Тип документа не совпадает с типом задания")

    result = validate_document(document.doc_type, document.data)
    now = utcnow()
    document.last_check = {**result, "checked_at": now.isoformat()}
    document.last_checked_at = now
    document.assignment_id = assignment.id
    document.is_submitted = True

    if not result["valid"]:
        db.commit()
        errors = [issue for issue in result["issues"] if issue["severity"] == "error"]
        raise AppError(
            422,
            "DOCUMENT_INVALID",
            f"Документ содержит ошибки: {result['errors_count']}. Исправьте их перед отправкой",
            details=errors,
        )

    submission = Submission(
        assignment_id=assignment.id,
        student_id=student.id,
        document_id=document.id,
        status=SubmissionStatus.CHECKED,
        attempt_no=next_attempt_no(db, assignment.id, student.id),
        check_report={"verdict": "accepted", "validation": result},
        submitted_at=now,
        checked_at=now,
    )
    db.add(submission)
    db.commit()
    db.refresh(submission)
    return submission
