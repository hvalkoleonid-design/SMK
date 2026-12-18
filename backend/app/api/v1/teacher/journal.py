from fastapi import APIRouter, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import DbSession
from app.core.errors import AppError
from app.models import Attendance, Group, Lesson
from app.schemas.journal import (
    AttendanceBulk,
    AttendanceRow,
    AttendanceSheet,
    JournalRead,
    LessonIn,
    LessonRead,
)
from app.services.common import get_or_404
from app.services.journal import build_journal, group_students, journal_csv

router = APIRouter(tags=["teacher: journal"])


def _attendance_sheet(db: Session, lesson: Lesson) -> AttendanceSheet:
    students = group_students(db, lesson.group_id)
    records = {
        row.student_id: row.status
        for row in db.scalars(select(Attendance).where(Attendance.lesson_id == lesson.id))
    }
    return AttendanceSheet(
        lesson=LessonRead.model_validate(lesson),
        rows=[
            AttendanceRow(student_id=s.id, full_name=s.full_name, status=records.get(s.id))
            for s in students
        ],
    )


@router.get("/groups/{group_id}/journal", response_model=JournalRead)
def get_journal(group_id: int, db: DbSession) -> JournalRead:
    group = get_or_404(db, Group, group_id, "Группа")
    return build_journal(db, group)


@router.get("/groups/{group_id}/journal/export")
def export_journal(group_id: int, db: DbSession) -> Response:
    group = get_or_404(db, Group, group_id, "Группа")
    content = journal_csv(build_journal(db, group))
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="journal-group-{group.id}.csv"'},
    )


@router.get("/groups/{group_id}/lessons", response_model=list[LessonRead])
def list_lessons(group_id: int, db: DbSession) -> list[Lesson]:
    get_or_404(db, Group, group_id, "Группа")
    return list(
        db.scalars(select(Lesson).where(Lesson.group_id == group_id).order_by(Lesson.lesson_date.desc(), Lesson.id))
    )


@router.post("/groups/{group_id}/lessons", response_model=LessonRead, status_code=201)
def create_lesson(group_id: int, payload: LessonIn, db: DbSession) -> Lesson:
    get_or_404(db, Group, group_id, "Группа")
    topic_clause = Lesson.topic.is_(None) if payload.topic is None else Lesson.topic == payload.topic
    duplicate = db.scalar(
        select(Lesson.id).where(
            Lesson.group_id == group_id,
            Lesson.lesson_date == payload.lesson_date,
            topic_clause,
        )
    )
    if duplicate is not None:
        raise AppError(409, "LESSON_EXISTS", "Такое занятие уже создано")

    lesson = Lesson(group_id=group_id, lesson_date=payload.lesson_date, topic=payload.topic)
    db.add(lesson)
    db.commit()
    db.refresh(lesson)
    return lesson


@router.get("/lessons/{lesson_id}/attendance", response_model=AttendanceSheet)
def get_attendance(lesson_id: int, db: DbSession) -> AttendanceSheet:
    lesson = get_or_404(db, Lesson, lesson_id, "Занятие")
    return _attendance_sheet(db, lesson)


@router.put("/lessons/{lesson_id}/attendance", response_model=AttendanceSheet)
def save_attendance(lesson_id: int, payload: AttendanceBulk, db: DbSession) -> AttendanceSheet:
    lesson = get_or_404(db, Lesson, lesson_id, "Занятие")
    allowed = {student.id for student in group_students(db, lesson.group_id)}
    foreign = sorted({item.student_id for item in payload.items if item.student_id not in allowed})
    if foreign:
        raise AppError(422, "STUDENT_NOT_IN_GROUP", f"Студенты не из этой группы: {foreign}")

    existing = {
        row.student_id: row
        for row in db.scalars(select(Attendance).where(Attendance.lesson_id == lesson.id))
    }
    for item in payload.items:
        record = existing.get(item.student_id)
        if record is None:
            db.add(Attendance(lesson_id=lesson.id, student_id=item.student_id, status=item.status))
        else:
            record.status = item.status
    db.commit()
    return _attendance_sheet(db, lesson)
