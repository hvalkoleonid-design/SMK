"""Сборка журнала успеваемости и посещаемости группы."""

from collections import defaultdict

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.models import Assignment, Attendance, Grade, Group, Lesson, Material, Submission, User
from app.models.enums import AttendanceStatus, UserRole
from app.schemas.journal import JournalAssignment, JournalGrade, JournalGroup, JournalRead, JournalStudent
from app.services.csv_io import build_csv

ATTENDED_STATUSES = {AttendanceStatus.PRESENT, AttendanceStatus.LATE}


def group_students(db: Session, group_id: int) -> list[User]:
    stmt = (
        select(User)
        .where(User.role == UserRole.STUDENT, User.group_id == group_id)
        .options(selectinload(User.group))
        .order_by(User.full_name)
    )
    return list(db.scalars(stmt))


def group_assignments(db: Session, group: Group) -> list[Assignment]:
    """Задания, видимые группе: своей специальности, опубликованные, для всей специальности или для этой группы."""
    stmt = (
        select(Assignment)
        .join(Material, Assignment.material_id == Material.id)
        .options(selectinload(Assignment.material))
        .where(
            Assignment.specialty_code == group.specialty_code,
            Material.is_published.is_(True),
            or_(Material.group_id.is_(None), Material.group_id == group.id),
        )
        .order_by(Material.created_at, Assignment.id)
    )
    return list(db.scalars(stmt))


def attendance_percent(attended: int, total: int) -> float | None:
    return round(attended * 100 / total, 1) if total else None


def build_journal(db: Session, group: Group) -> JournalRead:
    students = group_students(db, group.id)
    assignments = group_assignments(db, group)
    student_ids = [s.id for s in students]
    assignment_ids = [a.id for a in assignments]

    grades: dict[tuple[int, int], Grade] = {}
    latest_submissions: dict[tuple[int, int], Submission] = {}
    if student_ids and assignment_ids:
        for grade in db.scalars(
            select(Grade).where(Grade.student_id.in_(student_ids), Grade.assignment_id.in_(assignment_ids))
        ):
            grades[(grade.student_id, grade.assignment_id)] = grade
        # По возрастанию номера попытки: последняя запись в словаре — самая свежая.
        for submission in db.scalars(
            select(Submission)
            .where(Submission.student_id.in_(student_ids), Submission.assignment_id.in_(assignment_ids))
            .order_by(Submission.attempt_no)
        ):
            latest_submissions[(submission.student_id, submission.assignment_id)] = submission

    # Посещаемость считается по отмеченным занятиям; «уважительная» причина не входит в знаменатель.
    attendance_totals: dict[int, dict[str, int]] = defaultdict(lambda: {"attended": 0, "total": 0})
    rows = db.execute(
        select(Attendance.student_id, Attendance.status)
        .join(Lesson, Attendance.lesson_id == Lesson.id)
        .where(Lesson.group_id == group.id)
    ).all()
    for student_id, status in rows:
        if status == AttendanceStatus.EXCUSED:
            continue
        attendance_totals[student_id]["total"] += 1
        if status in ATTENDED_STATUSES:
            attendance_totals[student_id]["attended"] += 1

    journal_students: list[JournalStudent] = []
    for student in students:
        cells: list[JournalGrade] = []
        for assignment in assignments:
            key = (student.id, assignment.id)
            grade = grades.get(key)
            submission = latest_submissions.get(key)
            if grade is not None:
                cells.append(
                    JournalGrade(
                        assignment_id=assignment.id,
                        score=float(grade.score),
                        status="graded",
                        submission_id=submission.id if submission else None,
                    )
                )
            elif submission is not None:
                cells.append(
                    JournalGrade(
                        assignment_id=assignment.id,
                        score=None,
                        status="submitted",
                        submission_id=submission.id,
                    )
                )
            else:
                cells.append(JournalGrade(assignment_id=assignment.id, score=None, status="none", submission_id=None))

        totals = attendance_totals[student.id]
        journal_students.append(
            JournalStudent(
                id=student.id,
                full_name=student.full_name,
                grades=cells,
                attended=totals["attended"],
                total_lessons=totals["total"],
                attendance_percent=attendance_percent(totals["attended"], totals["total"]),
            )
        )

    return JournalRead(
        group=JournalGroup(id=group.id, name=group.name, specialty_code=group.specialty_code, course=group.course),
        assignments=[
            JournalAssignment(
                id=a.id,
                material_id=a.material_id,
                title=a.material.title,
                task_kind=a.task_kind,
                max_score=float(a.max_score),
                deadline=a.deadline,
            )
            for a in assignments
        ],
        students=journal_students,
    )


def journal_csv(journal: JournalRead) -> bytes:
    header = ["ФИО", *[a.title for a in journal.assignments], "Посещаемость, %"]
    rows: list[list[object]] = [header]
    for student in journal.students:
        cells: list[object] = [student.full_name]
        for cell in student.grades:
            if cell.status == "graded":
                cells.append(cell.score)
            elif cell.status == "submitted":
                cells.append("на проверке")
            else:
                cells.append("")
        cells.append("" if student.attendance_percent is None else student.attendance_percent)
        rows.append(cells)
    return build_csv(rows)
