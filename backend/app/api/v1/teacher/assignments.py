import json
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, File, UploadFile
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import DbSession, ExecutionDep
from app.core.errors import AppError
from app.models import Assignment, AssignmentTest, Material
from app.models.enums import MaterialKind
from app.schemas.content import AssignmentIn, AssignmentRead, AssignmentUpdate, TestCaseIn, TestsReplace
from app.schemas.execution import CheckReport, CodeCheckIn
from app.services.common import get_or_404
from app.services.execution.runner import ensure_runnable, run_check, spec_from_assignment
from app.services.rules import check_assignment_fields, check_tests_for_task

router = APIRouter(tags=["teacher: assignments"])

MAX_TESTS_FILE_BYTES = 1024 * 1024
ASSIGNMENT_NON_NULLABLE = ("task_kind", "statement", "max_score", "time_limit_ms", "memory_limit_mb")


def _load_assignment(db: Session, assignment_id: int) -> Assignment:
    stmt = (
        select(Assignment)
        .where(Assignment.id == assignment_id)
        .options(selectinload(Assignment.tests))
    )
    assignment = db.scalar(stmt)
    if assignment is None:
        raise AppError(404, "NOT_FOUND", f"Задание не найдено: id={assignment_id}")
    return assignment


def _normalize(data: dict[str, Any]) -> dict[str, Any]:
    if "max_score" in data:
        data["max_score"] = Decimal(str(data["max_score"]))
    return data


def _replace_tests(db: Session, assignment: Assignment, items: list[TestCaseIn]) -> Assignment:
    check_tests_for_task(assignment.task_kind, items)
    db.execute(delete(AssignmentTest).where(AssignmentTest.assignment_id == assignment.id))
    db.flush()
    for position, item in enumerate(items, start=1):
        db.add(
            AssignmentTest(
                assignment_id=assignment.id,
                position=position,
                is_hidden=item.is_hidden,
                weight=Decimal(str(item.weight)),
                stdin=item.stdin,
                expected_output=item.expected_output,
                call_expr=item.call_expr,
                expected_value=item.expected_value,
            )
        )
    db.commit()
    db.expire(assignment, ["tests"])
    return assignment


@router.post("/materials/{material_id}/assignment", response_model=AssignmentRead, status_code=201)
def create_assignment(material_id: int, payload: AssignmentIn, db: DbSession) -> Assignment:
    material = get_or_404(db, Material, material_id, "Материал")
    if material.kind != MaterialKind.PRACTICE:
        raise AppError(422, "MATERIAL_RULE", "Задание можно создать только для материала типа «practice»")
    if material.assignment is not None:
        raise AppError(409, "ASSIGNMENT_EXISTS", "К этому материалу уже привязано задание")

    check_assignment_fields(material.specialty_code, payload.task_kind, payload.language, payload.document_type)

    data = _normalize(payload.model_dump())
    assignment = Assignment(material_id=material.id, specialty_code=material.specialty_code, **data)
    db.add(assignment)
    db.commit()
    return _load_assignment(db, assignment.id)


@router.get("/assignments/{assignment_id}", response_model=AssignmentRead)
def get_assignment(assignment_id: int, db: DbSession) -> Assignment:
    return _load_assignment(db, assignment_id)


@router.patch("/assignments/{assignment_id}", response_model=AssignmentRead)
def update_assignment(assignment_id: int, payload: AssignmentUpdate, db: DbSession) -> Assignment:
    assignment = _load_assignment(db, assignment_id)
    data = payload.model_dump(exclude_unset=True)
    for key in ASSIGNMENT_NON_NULLABLE:
        if key in data and data[key] is None:
            raise AppError(422, "VALIDATION_ERROR", f"Поле «{key}» не может быть пустым")

    for key, value in _normalize(data).items():
        setattr(assignment, key, value)

    check_assignment_fields(
        assignment.specialty_code, assignment.task_kind, assignment.language, assignment.document_type
    )
    # Существующие тесты должны соответствовать новому типу задания.
    check_tests_for_task(assignment.task_kind, assignment.tests)

    db.commit()
    return _load_assignment(db, assignment.id)


@router.put("/assignments/{assignment_id}/tests", response_model=AssignmentRead)
def replace_tests(assignment_id: int, payload: TestsReplace, db: DbSession) -> Assignment:
    assignment = _load_assignment(db, assignment_id)
    _replace_tests(db, assignment, payload.tests)
    return _load_assignment(db, assignment.id)


@router.post("/assignments/{assignment_id}/tests/import", response_model=AssignmentRead)
def import_tests(assignment_id: int, db: DbSession, file: UploadFile = File(...)) -> Assignment:
    """Загрузка тестов JSON-файлом: список объектов или {"tests": [...]}. Полностью заменяет набор."""
    assignment = _load_assignment(db, assignment_id)
    raw = file.file.read(MAX_TESTS_FILE_BYTES + 1)
    if len(raw) > MAX_TESTS_FILE_BYTES:
        raise AppError(413, "FILE_TOO_LARGE", "Файл тестов больше 1 МБ")
    try:
        data = json.loads(raw.decode("utf-8-sig"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise AppError(422, "INVALID_JSON", "Файл тестов должен содержать корректный JSON") from exc

    items_raw = data.get("tests") if isinstance(data, dict) else data
    if not isinstance(items_raw, list):
        raise AppError(422, "INVALID_JSON", "Ожидается список тестов или объект с ключом «tests»")

    items: list[TestCaseIn] = []
    for number, item in enumerate(items_raw, start=1):
        try:
            items.append(TestCaseIn.model_validate(item))
        except ValidationError as exc:
            first = exc.errors()[0]
            raise AppError(422, "TEST_INVALID", f"Тест {number}: {first.get('msg', 'неверный формат')}") from exc

    _replace_tests(db, assignment, items)
    return _load_assignment(db, assignment.id)


@router.post("/assignments/{assignment_id}/dry-run", response_model=CheckReport)
def dry_run(assignment_id: int, payload: CodeCheckIn, db: DbSession, provider: ExecutionDep) -> dict[str, Any]:
    """Проверка эталонного решения по тестам задания. Раскрывает скрытые тесты, ничего не сохраняет."""
    assignment = _load_assignment(db, assignment_id)
    ensure_runnable(assignment, payload.language)
    spec = spec_from_assignment(assignment)
    return run_check(spec, payload.language, payload.source_code, provider, reveal_hidden=True)
