from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import CurrentStudent, DbSession, ExecutionDep
from app.core.errors import AppError
from app.models import Assignment, Submission, User
from app.models.enums import SpecialtyCode, SubmissionStatus
from app.schemas.execution import CheckReport, CodeCheckIn
from app.schemas.student import (
    StudentAssignmentRead,
    StudentTestView,
    SubmissionDetailView,
    SubmissionView,
    SubmitIn,
)
from app.services.access import get_own_document, get_visible_assignment
from app.services.execution.runner import ensure_runnable, run_check, spec_from_assignment
from app.services.submissions import my_status, next_attempt_no, submit_document, to_view

router = APIRouter(tags=["student: assignments"])


def _assignment_view(db: Session, assignment: Assignment, student: User) -> StudentAssignmentRead:
    return StudentAssignmentRead(
        id=assignment.id,
        material_id=assignment.material_id,
        material_title=assignment.material.title,
        specialty_code=assignment.specialty_code,
        task_kind=assignment.task_kind,
        language=assignment.language,
        statement=assignment.statement,
        starter_code=assignment.starter_code,
        document_type=assignment.document_type,
        max_score=float(assignment.max_score),
        time_limit_ms=assignment.time_limit_ms,
        memory_limit_mb=assignment.memory_limit_mb,
        deadline=assignment.deadline,
        visible_tests=[StudentTestView.model_validate(test) for test in assignment.tests if not test.is_hidden],
        hidden_tests_count=sum(1 for test in assignment.tests if test.is_hidden),
        my_status=my_status(db, assignment.id, student.id),
    )


@router.get("/assignments/{assignment_id}", response_model=StudentAssignmentRead)
def get_assignment(assignment_id: int, db: DbSession, student: CurrentStudent) -> StudentAssignmentRead:
    assignment = get_visible_assignment(db, assignment_id, student)
    return _assignment_view(db, assignment, student)


@router.post("/assignments/{assignment_id}/check", response_model=CheckReport)
def check_code(
    assignment_id: int,
    payload: CodeCheckIn,
    db: DbSession,
    student: CurrentStudent,
    provider: ExecutionDep,
) -> dict[str, Any]:
    """«Проверить»: прогон по тестам без сохранения попытки."""
    assignment = get_visible_assignment(db, assignment_id, student)
    ensure_runnable(assignment, payload.language)
    return run_check(spec_from_assignment(assignment), payload.language, payload.source_code, provider)


@router.post("/assignments/{assignment_id}/submit", response_model=SubmissionView, status_code=201)
def submit(
    assignment_id: int,
    payload: SubmitIn,
    db: DbSession,
    student: CurrentStudent,
    provider: ExecutionDep,
) -> SubmissionView:
    """«Отправить»: 09.02.07 — код проверяется и сохраняется; 38.02.01 — отправляется документ."""
    assignment = get_visible_assignment(db, assignment_id, student)

    if assignment.specialty_code == SpecialtyCode.IS_09:
        if payload.language is None or not payload.source_code:
            raise AppError(422, "VALIDATION_ERROR", "Укажите язык и код решения")
        ensure_runnable(assignment, payload.language)
        report = run_check(spec_from_assignment(assignment), payload.language, payload.source_code, provider)
        now = datetime.now(timezone.utc)
        submission = Submission(
            assignment_id=assignment.id,
            student_id=student.id,
            language=payload.language,
            source_code=payload.source_code,
            status=SubmissionStatus.CHECKED,
            attempt_no=next_attempt_no(db, assignment.id, student.id),
            check_report=report,
            submitted_at=now,
            checked_at=now,
        )
        db.add(submission)
        db.commit()
        db.refresh(submission)
        return to_view(db, submission)

    if payload.document_id is None:
        raise AppError(422, "VALIDATION_ERROR", "Укажите document_id: документ нужно создать в конструкторе")
    document = get_own_document(db, payload.document_id, student)
    submission = submit_document(db, document, assignment, student)
    return to_view(db, submission)


@router.get("/assignments/{assignment_id}/submissions", response_model=list[SubmissionView])
def list_my_submissions(assignment_id: int, db: DbSession, student: CurrentStudent) -> list[SubmissionView]:
    assignment = get_visible_assignment(db, assignment_id, student)
    submissions = db.scalars(
        select(Submission)
        .where(Submission.assignment_id == assignment.id, Submission.student_id == student.id)
        .order_by(Submission.attempt_no.desc())
    )
    return [to_view(db, item) for item in submissions]


@router.get("/submissions/{submission_id}", response_model=SubmissionDetailView)
def get_my_submission(submission_id: int, db: DbSession, student: CurrentStudent) -> SubmissionDetailView:
    submission = db.scalar(
        select(Submission).where(Submission.id == submission_id, Submission.student_id == student.id)
    )
    if submission is None:
        raise AppError(404, "NOT_FOUND", f"Работа не найдена: id={submission_id}")
    base = to_view(db, submission)
    return SubmissionDetailView(
        **base.model_dump(),
        source_code=submission.source_code,
        check_report=submission.check_report,
    )
