"""Сквозные сценарии шага 3: студент 09.02.07 и 38.02.01 через HTTP, Piston заменён на FakeProvider."""

from datetime import date

import pytest

from app.core.deps import get_execution_provider
from app.main import app as fastapi_app
from app.models.enums import SpecialtyCode, UserRole
from tests.fakes import FakeProvider, sum_stdin, unit_returns_five
from tests.helpers import make_group, make_user
from tests.samples import BALANCE_OK, make_inn12, with_changes

API = "/api/v1"
IS = SpecialtyCode.IS_09
ECON = SpecialtyCode.ECON_38


@pytest.fixture
def teacher_id() -> int:
    return make_user(UserRole.TEACHER, "Иванова Мария Петровна")


@pytest.fixture
def teacher(teacher_id: int) -> dict[str, str]:
    return {"X-Profile-Id": str(teacher_id)}


@pytest.fixture
def provider():
    fake = FakeProvider(sum_stdin)
    fastapi_app.dependency_overrides[get_execution_provider] = lambda: fake
    yield fake
    fastapi_app.dependency_overrides.pop(get_execution_provider, None)


def _profile(student_id: int) -> dict[str, str]:
    return {"X-Profile-Id": str(student_id)}


def _material(client, teacher, specialty: str, title: str, group_id: int | None = None) -> int:
    body = {"kind": "practice", "title": title, "specialty_code": specialty}
    if group_id is not None:
        body["group_id"] = group_id
    response = client.post(f"{API}/teacher/materials", json=body, headers=teacher)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def _assignment(client, teacher, material_id: int, **body) -> int:
    response = client.post(f"{API}/teacher/materials/{material_id}/assignment", json=body, headers=teacher)
    assert response.status_code == 201, response.text
    return response.json()["id"]


@pytest.fixture
def course(client, teacher):
    """Две группы 09.02.07, одна группа 38.02.01, по студенту в каждой, и три задания."""
    group_a = make_group("ИС-21", IS)
    group_b = make_group("ИС-22", IS)
    group_econ = make_group("ЭБ-21", ECON)
    student_a = make_user(UserRole.STUDENT, "Смирнов Алексей Игоревич", IS, group_a)
    student_b = make_user(UserRole.STUDENT, "Попов Дмитрий Сергеевич", IS, group_b)
    student_econ = make_user(UserRole.STUDENT, "Соколова Ольга Викторовна", ECON, group_econ)

    # Общее для всей специальности 09.02.07 задание с открытым и скрытым тестом.
    material_all = _material(client, teacher, "09.02.07", "Сумма двух чисел")
    assignment_all = _assignment(
        client, teacher, material_all, task_kind="stdio", language="python", statement="Сложите два числа",
        max_score=100,
    )
    response = client.put(
        f"{API}/teacher/assignments/{assignment_all}/tests",
        json={
            "tests": [
                {"stdin": "2 3\n", "expected_output": "5\n"},
                {"stdin": "-1 1\n", "expected_output": "0\n", "is_hidden": True},
            ]
        },
        headers=teacher,
    )
    assert response.status_code == 200, response.text

    # Задание только для группы ИС-22.
    material_group = _material(client, teacher, "09.02.07", "Только для ИС-22", group_id=group_b)
    assignment_group = _assignment(
        client, teacher, material_group, task_kind="stdio", language="python", statement="Для группы B"
    )

    # Экономика: баланс.
    material_econ = _material(client, teacher, "38.02.01", "Бухгалтерский баланс")
    assignment_econ = _assignment(
        client, teacher, material_econ, task_kind="document", document_type="balance", statement="Составьте баланс"
    )

    return {
        "student_a": student_a,
        "student_b": student_b,
        "student_econ": student_econ,
        "group_a": group_a,
        "assignment_all": assignment_all,
        "assignment_group": assignment_group,
        "assignment_econ": assignment_econ,
    }


# --- Видимость -------------------------------------------------------------

def test_student_sees_only_visible_materials(client, course):
    response = client.get(f"{API}/student/materials", headers=_profile(course["student_a"]))
    assert response.status_code == 200
    titles = [item["title"] for item in response.json()]
    assert "Сумма двух чисел" in titles
    assert "Только для ИС-22" not in titles
    assert "Бухгалтерский баланс" not in titles


def test_group_b_student_sees_group_material(client, course):
    response = client.get(f"{API}/student/materials", headers=_profile(course["student_b"]))
    titles = [item["title"] for item in response.json()]
    assert "Только для ИС-22" in titles


def test_assignment_hides_hidden_tests(client, course):
    response = client.get(
        f"{API}/student/assignments/{course['assignment_all']}",
        headers=_profile(course["student_a"]),
    )
    assert response.status_code == 200
    body = response.json()
    assert len(body["visible_tests"]) == 1
    assert body["hidden_tests_count"] == 1
    assert "-1 1" not in response.text
    assert body["my_status"]["status"] == "none"


def test_other_group_assignment_is_not_found(client, course):
    response = client.get(
        f"{API}/student/assignments/{course['assignment_group']}",
        headers=_profile(course["student_a"]),
    )
    assert response.status_code == 404


def test_economist_cannot_open_programming_assignment(client, course):
    response = client.get(
        f"{API}/student/assignments/{course['assignment_all']}",
        headers=_profile(course["student_econ"]),
    )
    assert response.status_code == 404


# --- Компилятор ------------------------------------------------------------

def test_check_runs_tests_without_saving(client, course, provider):
    response = client.post(
        f"{API}/student/assignments/{course['assignment_all']}/check",
        json={"language": "python", "source_code": "a, b = map(int, input().split())\nprint(a + b)\n"},
        headers=_profile(course["student_a"]),
    )
    assert response.status_code == 200, response.text
    report = response.json()
    assert report["verdict"] == "accepted"
    assert report["summary"] == {"passed": 2, "total": 2}
    hidden = next(item for item in report["tests"] if item["hidden"])
    assert "input" not in hidden
    assert len(provider.calls) == 2

    submissions = client.get(
        f"{API}/student/assignments/{course['assignment_all']}/submissions",
        headers=_profile(course["student_a"]),
    )
    assert submissions.json() == []


def test_policy_violation_blocks_execution(client, course, provider):
    response = client.post(
        f"{API}/student/assignments/{course['assignment_all']}/check",
        json={"language": "python", "source_code": "import os\nos.system('ls')\n"},
        headers=_profile(course["student_a"]),
    )
    assert response.status_code == 200
    assert response.json()["verdict"] == "rejected_by_policy"
    assert provider.calls == []


def test_wrong_language_is_rejected(client, course, provider):
    response = client.post(
        f"{API}/student/assignments/{course['assignment_all']}/check",
        json={"language": "cpp", "source_code": "int main() {}"},
        headers=_profile(course["student_a"]),
    )
    assert response.status_code == 422
    assert response.json()["code"] == "LANGUAGE_MISMATCH"


def test_submit_saves_attempt_with_report(client, course, provider):
    provider.stdout_for = lambda request: "0\n"
    response = client.post(
        f"{API}/student/assignments/{course['assignment_all']}/submit",
        json={"language": "python", "source_code": "print(0)\n"},
        headers=_profile(course["student_a"]),
    )
    assert response.status_code == 201, response.text
    submission = response.json()
    assert submission["attempt_no"] == 1
    assert submission["verdict"] == "wrong_answer"

    listing = client.get(
        f"{API}/student/assignments/{course['assignment_all']}/submissions",
        headers=_profile(course["student_a"]),
    ).json()
    assert len(listing) == 1

    detail = client.get(f"{API}/student/submissions/{submission['id']}", headers=_profile(course["student_a"]))
    assert detail.status_code == 200
    assert detail.json()["source_code"] == "print(0)\n"
    assert detail.json()["check_report"]["summary"]["total"] == 2

    other = client.get(f"{API}/student/submissions/{submission['id']}", headers=_profile(course["student_b"]))
    assert other.status_code == 404


def test_unit_assignment_flow(client, teacher, provider):
    group = make_group("ИС-31", IS)
    student = make_user(UserRole.STUDENT, "Кузнецова Анна Олеговна", IS, group)
    material = _material(client, teacher, "09.02.07", "Функция сложения")
    assignment = _assignment(
        client, teacher, material, task_kind="unit", language="python", statement="Реализуйте solve(a, b)"
    )
    response = client.put(
        f"{API}/teacher/assignments/{assignment}/tests",
        json={"tests": [{"call_expr": "solve(2, 3)", "expected_value": "5"}]},
        headers=teacher,
    )
    assert response.status_code == 200, response.text

    provider.stdout_for = unit_returns_five
    submitted = client.post(
        f"{API}/student/assignments/{assignment}/submit",
        json={"language": "python", "source_code": "def solve(a, b):\n    return a + b\n"},
        headers=_profile(student),
    )
    assert submitted.status_code == 201, submitted.text
    assert submitted.json()["verdict"] == "accepted"


def test_run_endpoint_is_for_programming_students_only(client, course, provider):
    allowed = client.post(
        f"{API}/execution/run",
        json={"language": "python", "source_code": "print(5)", "stdin": "2 3"},
        headers=_profile(course["student_a"]),
    )
    assert allowed.status_code == 200, allowed.text
    assert allowed.json()["status"] == "ok"

    forbidden = client.post(
        f"{API}/execution/run",
        json={"language": "python", "source_code": "print(5)"},
        headers=_profile(course["student_econ"]),
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["code"] == "FORBIDDEN_SPECIALTY"


def test_teacher_dry_run_uses_hidden_tests(client, teacher, course, provider):
    response = client.post(
        f"{API}/teacher/assignments/{course['assignment_all']}/dry-run",
        json={"language": "python", "source_code": "a, b = map(int, input().split())\nprint(a + b)\n"},
        headers=teacher,
    )
    assert response.status_code == 200, response.text
    hidden = next(item for item in response.json()["tests"] if item["hidden"])
    assert hidden["input"] == "-1 1\n"


# --- Документы 38.02.01 ----------------------------------------------------

def test_templates_are_for_economists_only(client, course):
    forbidden = client.get(f"{API}/documents/templates", headers=_profile(course["student_a"]))
    assert forbidden.status_code == 403

    allowed = client.get(f"{API}/documents/templates", headers=_profile(course["student_econ"]))
    assert allowed.status_code == 200
    assert {item["doc_type"] for item in allowed.json()} == {"balance", "invoice", "payment_order", "payroll", "act"}


def test_document_check_submit_flow(client, course):
    profile = _profile(course["student_econ"])
    broken = with_changes(BALANCE_OK, lines__1700=250000)
    created = client.post(
        f"{API}/student/documents",
        json={"doc_type": "balance", "title": "Баланс ООО", "data": broken, "assignment_id": course["assignment_econ"]},
        headers=profile,
    )
    assert created.status_code == 201, created.text
    document_id = created.json()["id"]

    checked = client.post(f"{API}/student/documents/{document_id}/check", headers=profile)
    assert checked.status_code == 200
    assert checked.json()["valid"] is False
    assert any(issue["code"] == "BAL-04" for issue in checked.json()["issues"])

    blocked = client.post(
        f"{API}/student/documents/{document_id}/submit",
        json={},
        headers=profile,
    )
    assert blocked.status_code == 422
    assert blocked.json()["code"] == "DOCUMENT_INVALID"
    assert blocked.json()["details"]

    fixed = client.put(f"{API}/student/documents/{document_id}", json={"data": BALANCE_OK}, headers=profile)
    assert fixed.status_code == 200

    submitted = client.post(f"{API}/student/documents/{document_id}/submit", json={}, headers=profile)
    assert submitted.status_code == 201, submitted.text
    assert submitted.json()["verdict"] == "accepted"
    assert submitted.json()["document_id"] == document_id


def test_document_validate_endpoint_does_not_save(client, course):
    response = client.post(
        f"{API}/documents/validate",
        json={"doc_type": "invoice", "data": {"number": "1"}},
        headers=_profile(course["student_econ"]),
    )
    assert response.status_code == 200
    body = response.json()
    assert body["valid"] is False
    assert body["errors_count"] > 0
    assert client.get(f"{API}/student/documents", headers=_profile(course["student_econ"])).json() == []


def test_document_owner_only(client, course):
    created = client.post(
        f"{API}/student/documents",
        json={"doc_type": "balance", "title": "Черновик", "data": BALANCE_OK},
        headers=_profile(course["student_econ"]),
    )
    document_id = created.json()["id"]
    other_econ = make_user(UserRole.STUDENT, "Лебедева Екатерина Андреевна", ECON, course["group_a"])
    response = client.get(f"{API}/student/documents/{document_id}", headers=_profile(other_econ))
    assert response.status_code == 404


def test_payroll_document_uses_configured_rates(client, course):
    data = {
        "period": "2025-12",
        "employee_name": "Петров",
        "salary": 50000,
        "bonus": 10000,
        "ndfl": 7800,
        "contributions": 18120,
        "to_pay": 52200,
        "deductions": [],
    }
    response = client.post(
        f"{API}/documents/validate",
        json={"doc_type": "payroll", "data": data},
        headers=_profile(course["student_econ"]),
    )
    assert response.json()["valid"] is True


def test_inn12_example_in_invoice_is_accepted(client, course):
    data = {
        "number": "5",
        "date": "2025-12-31",
        "seller": {"name": "ИП Иванов", "inn": make_inn12("5001007321"), "kpp": ""},
        "buyer": {"name": "ООО «Василёк»", "inn": "7707083893", "kpp": "770701001"},
        "vat_rate": 20,
        "items": [{"name": "Услуги", "net": 1000}],
        "net_total": 1000,
        "vat_amount": 200,
        "total": 1200,
    }
    response = client.post(
        f"{API}/documents/validate",
        json={"doc_type": "invoice", "data": data},
        headers=_profile(course["student_econ"]),
    )
    codes = {issue["code"] for issue in response.json()["issues"] if issue["severity"] == "error"}
    assert "INV-04" not in codes
    assert "INV-05" not in codes


# --- Оценки и посещаемость -----------------------------------------------

def test_grades_and_attendance_for_student(client, course, teacher, provider):
    profile = _profile(course["student_a"])
    submitted = client.post(
        f"{API}/student/assignments/{course['assignment_all']}/submit",
        json={"language": "python", "source_code": "a, b = map(int, input().split())\nprint(a + b)\n"},
        headers=profile,
    )
    submission_id = submitted.json()["id"]

    graded = client.put(
        f"{API}/teacher/submissions/{submission_id}/grade",
        json={"score": 90, "feedback": "Хорошо"},
        headers=teacher,
    )
    assert graded.status_code == 200

    grades = client.get(f"{API}/student/grades", headers=profile).json()
    row = next(item for item in grades if item["assignment_id"] == course["assignment_all"])
    assert row["status"] == "graded"
    assert row["score"] == 90
    assert row["feedback"] == "Хорошо"

    lesson = client.post(
        f"{API}/teacher/groups/{course['group_a']}/lessons",
        json={"lesson_date": date.today().isoformat(), "topic": "Ввод-вывод"},
        headers=teacher,
    ).json()
    client.put(
        f"{API}/teacher/lessons/{lesson['id']}/attendance",
        json={"items": [{"student_id": course["student_a"], "status": "late"}]},
        headers=teacher,
    )
    attendance = client.get(f"{API}/student/attendance", headers=profile).json()
    assert attendance["total_lessons"] == 1
    assert attendance["attendance_percent"] == 100.0
