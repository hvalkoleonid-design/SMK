from typing import Any

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.deps import CurrentStudent, DbSession
from app.models import Assignment, Attendance, Grade, Lesson, Submission
from app.models.enums import AttendanceStatus
from app.schemas.student import AttendanceItem, GradeItem, MyAttendance
from app.services.access import visible_assignments_stmt
from app.services.journal import ATTENDED_STATUSES, attendance_percent

router = APIRouter(tags=["student: journal"])


@router.get("/grades", response_model=list[GradeItem])
def my_grades(db: DbSession, student: CurrentStudent) -> list[dict[str, Any]]:
    assignments = db.scalars(
        visible_assignments_stmt(student).options(selectinload(Assignment.material)).order_by(Assignment.id)
    )
    grades = {
        grade.assignment_id: grade
        for grade in db.scalars(select(Grade).where(Grade.student_id == student.id))
    }
    submitted_ids = set(
        db.scalars(select(Submission.assignment_id).where(Submission.student_id == student.id)).all()
    )

    rows: list[dict[str, Any]] = []
    for assignment in assignments:
        grade = grades.get(assignment.id)
        if grade is not None:
            status, score, feedback, graded_at = "graded", float(grade.score), grade.feedback, grade.graded_at
        elif assignment.id in submitted_ids:
            status, score, feedback, graded_at = "submitted", None, None, None
        else:
            status, score, feedback, graded_at = "none", None, None, None
        rows.append(
            {
                "assignment_id": assignment.id,
                "assignment_title": assignment.material.title,
                "max_score": float(assignment.max_score),
                "status": status,
                "score": score,
                "feedback": feedback,
                "graded_at": graded_at,
            }
        )
    return rows


@router.get("/attendance", response_model=MyAttendance)
def my_attendance(db: DbSession, student: CurrentStudent) -> dict[str, Any]:
    lessons: list[Lesson] = []
    if student.group_id is not None:
        lessons = list(
            db.scalars(
                select(Lesson).where(Lesson.group_id == student.group_id).order_by(Lesson.lesson_date.desc(), Lesson.id)
            )
        )
    records: dict[int, AttendanceStatus] = {
        record.lesson_id: record.status
        for record in db.scalars(select(Attendance).where(Attendance.student_id == student.id))
    }

    items = [
        AttendanceItem(
            lesson_id=lesson.id,
            lesson_date=lesson.lesson_date,
            topic=lesson.topic,
            status=records.get(lesson.id),
        )
        for lesson in lessons
    ]
    counted = [status for status in records.values() if status != AttendanceStatus.EXCUSED]
    attended = sum(1 for status in counted if status in ATTENDED_STATUSES)
    return {
        "items": items,
        "attended": attended,
        "total_lessons": len(counted),
        "attendance_percent": attendance_percent(attended, len(counted)),
    }
