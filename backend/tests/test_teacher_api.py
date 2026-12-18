"""Сценарии шага 2: профили, группы, студенты, материалы, задания, оценки, журнал."""

from datetime import date

import pytest

from app.db.session import SessionLocal
from app.models import Submission
from app.models.enums import CodeLanguage, SubmissionStatus, UserRole, SpecialtyCode
from tests.helpers import make_group, make_user

API = "/api/v1"
PDF_BYTES = b"%PDF-1.4\n% test document\n" + b"0" * 200


@pytest.fixture
def teacher_id() -> int:
    return make_user(UserRole.TEACHER, "Иванова Мария Петровна")


@pytest.fixture
def headers(teacher_id: int) -> dict[str, str]:
    return {"X-Profile-Id": str(teacher_id)}


def _create_practice(client, headers, specialty: str = "09.02.07", title: str = "Сумма чисел") -> int:
    response = client.post(
        f"{API}/teacher/materials",
        json={"kind": "practice", "title": title, "specialty_code": specialty},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


# --- Доступ по ролям -------------------------------------------------------

def test_teacher_routes_require_profile_header(client):
    response = client.get(f"{API}/teacher/groups")
    assert response.status_code == 401
    assert response.json()["code"] == "PROFILE_REQUIRED"


def test_student_cannot_open_teacher_routes(client):
    group_id = make_group()
    student_id = make_user(UserRole.STUDENT, "Смирнов Алексей Игоревич", SpecialtyCode.IS_09, group_id)
    response = client.get(f"{API}/teacher/groups", headers={"X-Profile-Id": str(student_id)})
    assert response.status_code == 403
    assert response.json()["code"] == "FORBIDDEN_ROLE"


def test_public_profiles_and_groups(client, headers):
    group_id = make_group()
    make_user(UserRole.STUDENT, "Смирнов Алексей Игоревич", SpecialtyCode.IS_09, group_id)

    profiles = client.get(f"{API}/profiles", params={"role": "student", "specialty": "09.02.07"})
    assert profiles.status_code == 200
    body = profiles.json()
    assert [p["full_name"] for p in body] == ["Смирнов Алексей Игоревич"]
    assert body[0]["group_name"] == "ИС-21"

    groups = client.get(f"{API}/groups", params={"specialty": "38.02.01"})
    assert groups.status_code == 200
    assert groups.json() == []


# --- Группы и студенты -----------------------------------------------------

def test_group_crud_rules(client, headers):
    created = client.post(
        f"{API}/teacher/groups",
        json={"name": "ИС-21", "specialty_code": "09.02.07", "course": 2},
        headers=headers,
    )
    assert created.status_code == 201
    group_id = created.json()["id"]

    duplicate = client.post(
        f"{API}/teacher/groups",
        json={"name": "ИС-21", "specialty_code": "09.02.07", "course": 2},
        headers=headers,
    )
    assert duplicate.status_code == 409

    bad_course = client.patch(f"{API}/teacher/groups/{group_id}", json={"course": 5}, headers=headers)
    assert bad_course.status_code == 422

    student = client.post(
        f"{API}/teacher/students",
        json={"full_name": "Попов Дмитрий", "specialty_code": "09.02.07", "group_id": group_id},
        headers=headers,
    )
    assert student.status_code == 201

    wrong_specialty = client.post(
        f"{API}/teacher/students",
        json={"full_name": "Морозов Иван", "specialty_code": "38.02.01", "group_id": group_id},
        headers=headers,
    )
    assert wrong_specialty.status_code == 422
    assert wrong_specialty.json()["code"] == "SPECIALTY_MISMATCH"

    blocked = client.delete(f"{API}/teacher/groups/{group_id}", headers=headers)
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "GROUP_HAS_STUDENTS"

    groups = client.get(f"{API}/teacher/groups", headers=headers).json()
    assert groups[0]["students_count"] == 1


def test_import_students_csv_with_errors(client, headers):
    group_id = make_group("ИС-21", SpecialtyCode.IS_09)
    assert group_id
    csv_text = (
        "ФИО;Специальность;Группа\n"
        "Смирнов Алексей Игоревич;09.02.07;ИС-21\n"
        "Кузнецова Анна Олеговна;38.02.01;ИС-21\n"
        "Неизвестная Группа;09.02.07;ЗЗ-99\n"
    )
    response = client.post(
        f"{API}/teacher/students/import",
        files={"file": ("students.csv", csv_text.encode("utf-8"), "text/csv")},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["created"] == 1
    assert [e["line"] for e in body["errors"]] == [3, 4]


# --- Материалы ---------------------------------------------------------------

def test_lecture_requires_text_and_accepts_pdf(client, headers):
    no_text = client.post(
        f"{API}/teacher/materials",
        json={"kind": "lecture", "title": "Лекция", "specialty_code": "09.02.07"},
        headers=headers,
    )
    assert no_text.status_code == 422
    assert no_text.json()["code"] == "MATERIAL_RULE"

    created = client.post(
        f"{API}/teacher/materials",
        json={"kind": "lecture", "title": "Лекция", "specialty_code": "09.02.07", "text_content": "# Текст"},
        headers=headers,
    )
    assert created.status_code == 201
    material_id = created.json()["id"]
    assert created.json()["has_file"] is False

    not_pdf = client.post(
        f"{API}/teacher/materials/{material_id}/file",
        files={"file": ("notes.txt", b"plain text", "text/plain")},
        headers=headers,
    )
    assert not_pdf.status_code == 422

    uploaded = client.post(
        f"{API}/teacher/materials/{material_id}/file",
        files={"file": ("lecture.pdf", PDF_BYTES, "application/pdf")},
        headers=headers,
    )
    assert uploaded.status_code == 200
    assert uploaded.json()["has_file"] is True
    assert uploaded.json()["file_name"] == "lecture.pdf"

    downloaded = client.get(f"{API}/teacher/materials/{material_id}/file", headers=headers)
    assert downloaded.status_code == 200
    assert downloaded.content == PDF_BYTES


def test_video_requires_http_url(client, headers):
    response = client.post(
        f"{API}/teacher/materials",
        json={"kind": "video", "title": "Видео", "specialty_code": "09.02.07", "video_url": "ftp://x"},
        headers=headers,
    )
    assert response.status_code == 422


# --- Задания и тесты ---------------------------------------------------------

def test_stdio_assignment_and_tests_rules(client, headers):
    material_id = _create_practice(client, headers)

    created = client.post(
        f"{API}/teacher/materials/{material_id}/assignment",
        json={"task_kind": "stdio", "language": "python", "statement": "Сложите два числа"},
        headers=headers,
    )
    assert created.status_code == 201
    assignment_id = created.json()["id"]

    duplicate = client.post(
        f"{API}/teacher/materials/{material_id}/assignment",
        json={"task_kind": "stdio", "language": "python", "statement": "ещё раз"},
        headers=headers,
    )
    assert duplicate.status_code == 409

    unit_fields_for_stdio = client.put(
        f"{API}/teacher/assignments/{assignment_id}/tests",
        json={"tests": [{"call_expr": "solve(1, 2)", "expected_value": "3"}]},
        headers=headers,
    )
    assert unit_fields_for_stdio.status_code == 422
    assert unit_fields_for_stdio.json()["code"] == "TEST_INVALID"

    replaced = client.put(
        f"{API}/teacher/assignments/{assignment_id}/tests",
        json={
            "tests": [
                {"stdin": "2 3\n", "expected_output": "5"},
                {"stdin": "-1 1\n", "expected_output": "0", "is_hidden": True},
            ]
        },
        headers=headers,
    )
    assert replaced.status_code == 200, replaced.text
    tests = replaced.json()["tests"]
    assert [t["position"] for t in tests] == [1, 2]
    assert tests[1]["is_hidden"] is True


def test_style_assignment_rejects_non_python_and_tests(client, headers):
    material_id = _create_practice(client, headers)
    not_python = client.post(
        f"{API}/teacher/materials/{material_id}/assignment",
        json={"task_kind": "style", "language": "cpp", "statement": "PEP8"},
        headers=headers,
    )
    assert not_python.status_code == 422

    ok = client.post(
        f"{API}/teacher/materials/{material_id}/assignment",
        json={"task_kind": "style", "language": "python", "statement": "PEP8"},
        headers=headers,
    )
    assert ok.status_code == 201
    with_tests = client.put(
        f"{API}/teacher/assignments/{ok.json()['id']}/tests",
        json={"tests": [{"stdin": "1", "expected_output": "1"}]},
        headers=headers,
    )
    assert with_tests.status_code == 422
    assert with_tests.json()["code"] == "TESTS_NOT_ALLOWED"


def test_document_assignment_for_economics(client, headers):
    material_id = _create_practice(client, headers, specialty="38.02.01", title="Баланс")
    missing_type = client.post(
        f"{API}/teacher/materials/{material_id}/assignment",
        json={"task_kind": "document", "statement": "Составьте баланс"},
        headers=headers,
    )
    assert missing_type.status_code == 422

    created = client.post(
        f"{API}/teacher/materials/{material_id}/assignment",
        json={"task_kind": "document", "document_type": "balance", "statement": "Составьте баланс"},
        headers=headers,
    )
    assert created.status_code == 201
    assert created.json()["document_type"] == "balance"
    assert created.json()["language"] is None


def test_tests_import_from_json(client, headers):
    material_id = _create_practice(client, headers)
    assignment_id = client.post(
        f"{API}/teacher/materials/{material_id}/assignment",
        json={"task_kind": "unit", "language": "python", "statement": "solve"},
        headers=headers,
    ).json()["id"]

    payload = b'{"tests": [{"call_expr": "solve(2, 3)", "expected_value": "5"}]}'
    response = client.post(
        f"{API}/teacher/assignments/{assignment_id}/tests/import",
        files={"file": ("tests.json", payload, "application/json")},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["tests"][0]["call_expr"] == "solve(2, 3)"

    broken = client.post(
        f"{API}/teacher/assignments/{assignment_id}/tests/import",
        files={
            "file": (
                "tests.json",
                b'[{"call_expr": "solve(1)", "expected_value": "not json"}]',
                "application/json",
            )
        },
        headers=headers,
    )
    assert broken.status_code == 422


# --- Проверка работ, оценки, журнал -----------------------------------------

def _student_with_submission(group_id: int, assignment_id: int, name: str, attempt: int = 1) -> tuple[int, int]:
    student_id = make_user(UserRole.STUDENT, name, SpecialtyCode.IS_09, group_id)
    with SessionLocal() as db:
        submission = Submission(
            assignment_id=assignment_id,
            student_id=student_id,
            language=CodeLanguage.PYTHON,
            source_code="print(5)",
            status=SubmissionStatus.CHECKED,
            attempt_no=attempt,
            check_report={"verdict": "accepted", "summary": {"passed": 2, "total": 2}},
        )
        db.add(submission)
        db.commit()
        return student_id, submission.id


def test_grading_and_journal(client, headers, teacher_id):
    group_id = make_group("ИС-21", SpecialtyCode.IS_09)
    material_id = _create_practice(client, headers)
    assignment_id = client.post(
        f"{API}/teacher/materials/{material_id}/assignment",
        json={"task_kind": "stdio", "language": "python", "statement": "сумма", "max_score": 10},
        headers=headers,
    ).json()["id"]
    client.put(
        f"{API}/teacher/assignments/{assignment_id}/tests",
        json={"tests": [{"stdin": "2 3", "expected_output": "5"}]},
        headers=headers,
    )

    student_a, submission_a = _student_with_submission(group_id, assignment_id, "Смирнов Алексей Игоревич")
    student_b = make_user(UserRole.STUDENT, "Попов Дмитрий Сергеевич", SpecialtyCode.IS_09, group_id)

    listing = client.get(f"{API}/teacher/assignments/{assignment_id}/submissions", headers=headers)
    assert listing.status_code == 200
    items = listing.json()
    assert len(items) == 1
    assert items[0]["student"]["full_name"] == "Смирнов Алексей Игоревич"
    assert items[0]["verdict"] == "accepted"

    too_high = client.put(
        f"{API}/teacher/submissions/{submission_a}/grade",
        json={"score": 11},
        headers=headers,
    )
    assert too_high.status_code == 422
    assert too_high.json()["code"] == "SCORE_OUT_OF_RANGE"

    graded = client.put(
        f"{API}/teacher/submissions/{submission_a}/grade",
        json={"score": 9, "feedback": "Хорошо, но без проверки ввода"},
        headers=headers,
    )
    assert graded.status_code == 200, graded.text
    assert graded.json()["score"] == 9
    assert graded.json()["graded_by"] == teacher_id

    detail = client.get(f"{API}/teacher/submissions/{submission_a}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["status"] == "graded"
    assert detail.json()["grade"]["feedback"] == "Хорошо, но без проверки ввода"

    lesson = client.post(
        f"{API}/teacher/groups/{group_id}/lessons",
        json={"lesson_date": date.today().isoformat(), "topic": "Ввод-вывод"},
        headers=headers,
    )
    assert lesson.status_code == 201
    lesson_id = lesson.json()["id"]

    attendance = client.put(
        f"{API}/teacher/lessons/{lesson_id}/attendance",
        json={"items": [{"student_id": student_a, "status": "present"}, {"student_id": student_b, "status": "absent"}]},
        headers=headers,
    )
    assert attendance.status_code == 200, attendance.text

    foreign = client.put(
        f"{API}/teacher/lessons/{lesson_id}/attendance",
        json={"items": [{"student_id": teacher_id, "status": "present"}]},
        headers=headers,
    )
    assert foreign.status_code == 422

    journal = client.get(f"{API}/teacher/groups/{group_id}/journal", headers=headers)
    assert journal.status_code == 200, journal.text
    body = journal.json()
    assert [a["title"] for a in body["assignments"]] == ["Сумма чисел"]
    rows = {s["full_name"]: s for s in body["students"]}
    smirnov = rows["Смирнов Алексей Игоревич"]
    assert smirnov["grades"][0]["score"] == 9
    assert smirnov["grades"][0]["status"] == "graded"
    assert smirnov["attendance_percent"] == 100.0
    popov = rows["Попов Дмитрий Сергеевич"]
    assert popov["grades"][0]["status"] == "none"
    assert popov["attendance_percent"] == 0.0

    export = client.get(f"{API}/teacher/groups/{group_id}/journal/export", headers=headers)
    assert export.status_code == 200
    assert export.headers["content-type"].startswith("text/csv")
    assert "Смирнов Алексей Игоревич" in export.content.decode("utf-8-sig")


def test_latest_only_filter_keeps_last_attempt(client, headers):
    group_id = make_group("ИС-21", SpecialtyCode.IS_09)
    material_id = _create_practice(client, headers)
    assignment_id = client.post(
        f"{API}/teacher/materials/{material_id}/assignment",
        json={"task_kind": "style", "language": "python", "statement": "PEP8"},
        headers=headers,
    ).json()["id"]
    student_id, _ = _student_with_submission(group_id, assignment_id, "Кузнецова Анна Олеговна", attempt=1)
    with SessionLocal() as db:
        db.add(
            Submission(
                assignment_id=assignment_id,
                student_id=student_id,
                language=CodeLanguage.PYTHON,
                source_code="x = 1",
                status=SubmissionStatus.PENDING,
                attempt_no=2,
            )
        )
        db.commit()

    latest = client.get(f"{API}/teacher/assignments/{assignment_id}/submissions", headers=headers).json()
    assert len(latest) == 1
    assert latest[0]["attempt_no"] == 2

    all_attempts = client.get(
        f"{API}/teacher/assignments/{assignment_id}/submissions",
        params={"latest_only": "false"},
        headers=headers,
    ).json()
    assert len(all_attempts) == 2
