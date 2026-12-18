from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.deps import CurrentTeacher, DbSession
from app.core.errors import AppError
from app.models import Assignment, Grade, Submission, User
from app.models.enums import SubmissionStatus
from app.schemas.grading import (
    AttemptBrief,
    DocumentBrief,
    GradeIn,
    GradeRead,
    SubmissionDetail,
    SubmissionListItem,
)
from app.schemas.people import StudentBrief
from app.services.common import get_or_404

router = APIRouter(tags=["teacher: grading"])


def _brief(student: User) -> StudentBrief:
    return StudentBrief(id=student.id, full_name=student.full_name, group_name=student.group_name)


def _verdict(submission: Submission) -> str | None:
    report = submission.check_report or {}
    verdict = report.get("verdict")
    return verdict if isinstance(verdict, str) else None


@router.get("/assignments/{assignment_id}/submissions", response_model=list[SubmissionListItem])
def list_submissions(
    assignment_id: int,
    db: DbSession,
    group_id: int | None = None,
    status: SubmissionStatus | None = None,
    latest_only: bool = True,
) -> list[SubmissionListItem]:
    assignment = get_or_404(db, Assignment, assignment_id, "Задание")
    stmt = (
        select(Submission)
        .where(Submission.assignment_id == assignment.id)
        .options(selectinload(Submission.student).selectinload(User.group))
    )
    if group_id is not None:
        stmt = stmt.join(User, Submission.student_id == User.id).where(User.group_id == group_id)
    if status is not None:
        stmt = stmt.where(Submission.status == status)
    submissions = list(
        db.scalars(stmt.order_by(Submission.submitted_at.desc(), Submission.attempt_no.desc()))
    )

    if latest_only:
        latest: dict[int, Submission] = {}
        for submission in submissions:  # первый встреченный для студента — самый свежий
            latest.setdefault(submission.student_id, submission)
        submissions = list(latest.values())

    grades = {
        grade.student_id: grade
        for grade in db.scalars(select(Grade).where(Grade.assignment_id == assignment.id))
    }
    return [
        SubmissionListItem(
            id=sub.id,
            attempt_no=sub.attempt_no,
            status=sub.status,
            language=sub.language,
            submitted_at=sub.submitted_at,
            checked_at=sub.checked_at,
            student=_brief(sub.student),
            has_document=sub.document_id is not None,
            verdict=_verdict(sub),
            grade=float(grades[sub.student_id].score) if sub.student_id in grades else None,
        )
        for sub in submissions
    ]


@router.get("/submissions/{submission_id}", response_model=SubmissionDetail)
def get_submission(submission_id: int, db: DbSession) -> SubmissionDetail:
    submission = get_or_404(db, Submission, submission_id, "Работа")
    attempts = list(
        db.scalars(
            select(Submission)
            .where(
                Submission.assignment_id == submission.assignment_id,
                Submission.student_id == submission.student_id,
            )
            .order_by(Submission.attempt_no)
        )
    )
    grade = db.scalar(
        select(Grade).where(
            Grade.assignment_id == submission.assignment_id,
            Grade.student_id == submission.student_id,
        )
    )
    document = submission.document
    return SubmissionDetail(
        id=submission.id,
        assignment_id=submission.assignment_id,
        assignment_title=submission.assignment.material.title,
        student=_brief(submission.student),
        attempt_no=submission.attempt_no,
        status=submission.status,
        language=submission.language,
        source_code=submission.source_code,
        document=DocumentBrief.model_validate(document) if document else None,
        check_report=submission.check_report,
        submitted_at=submission.submitted_at,
        checked_at=submission.checked_at,
        grade=GradeRead.model_validate(grade) if grade else None,
        attempts=[
            AttemptBrief(
                id=item.id,
                attempt_no=item.attempt_no,
                status=item.status,
                submitted_at=item.submitted_at,
                verdict=_verdict(item),
            )
            for item in attempts
        ],
    )


@router.put("/submissions/{submission_id}/grade", response_model=GradeRead)
def grade_submission(submission_id: int, payload: GradeIn, db: DbSession, teacher: CurrentTeacher) -> Grade:
    submission = get_or_404(db, Submission, submission_id, "Работа")
    assignment = submission.assignment
    if payload.score > float(assignment.max_score):
        raise AppError(422, "SCORE_OUT_OF_RANGE", f"Оценка не может быть выше максимума: {assignment.max_score}")

    now = datetime.now(timezone.utc)
    grade = db.scalar(
        select(Grade).where(
            Grade.assignment_id == assignment.id,
            Grade.student_id == submission.student_id,
        )
    )
    if grade is None:
        grade = Grade(assignment_id=assignment.id, student_id=submission.student_id, score=Decimal("0"))
        db.add(grade)

    grade.submission_id = submission.id
    grade.score = Decimal(str(payload.score))
    grade.feedback = payload.feedback
    grade.graded_by = teacher.id
    grade.graded_at = now

    submission.status = SubmissionStatus.GRADED
    if submission.checked_at is None:
        submission.checked_at = now

    db.commit()
    db.refresh(grade)
    return grade
