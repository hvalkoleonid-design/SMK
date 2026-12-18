"""Правила согласованности данных (чистые функции, без обращения к БД).

Здесь живут ограничения, которые нельзя выразить одним CHECK в PostgreSQL:
например, «для stdio-задания тест обязан иметь expected_output».
"""

import json
from collections.abc import Sequence
from typing import Protocol

from app.core.errors import AppError
from app.models.enums import CodeLanguage, DocType, MaterialKind, SpecialtyCode, TaskKind

TASK_LABELS: dict[TaskKind, str] = {
    TaskKind.STDIO: "ввод-вывод",
    TaskKind.UNIT: "юнит-тесты",
    TaskKind.STYLE: "проверка стиля PEP8",
    TaskKind.DOCUMENT: "конструктор документов",
}


class TestLike(Protocol):
    """Минимальный интерфейс теста: подходят и ORM-объекты, и схемы TestCaseIn."""

    is_hidden: bool
    stdin: str | None
    expected_output: str | None
    call_expr: str | None
    expected_value: str | None


def check_material_fields(kind: MaterialKind, text_content: str | None, video_url: str | None) -> None:
    if kind == MaterialKind.LECTURE and not (text_content or "").strip():
        raise AppError(
            422,
            "MATERIAL_RULE",
            "Для лекции укажите текст. PDF можно прикрепить после создания материала",
        )
    if kind == MaterialKind.VIDEO and not video_url:
        raise AppError(422, "MATERIAL_RULE", "Для видео укажите ссылку (video_url)")
    if video_url and not video_url.startswith(("http://", "https://")):
        raise AppError(422, "MATERIAL_RULE", "Ссылка на видео должна начинаться с http:// или https://")


def check_assignment_fields(
    specialty: SpecialtyCode,
    task_kind: TaskKind,
    language: CodeLanguage | None,
    document_type: DocType | None,
) -> None:
    """Согласованность специальности, типа задания, языка и типа документа."""
    if specialty == SpecialtyCode.IS_09:
        if task_kind == TaskKind.DOCUMENT:
            raise AppError(422, "ASSIGNMENT_RULE", "Для 09.02.07 тип «document» недоступен")
        if language is None:
            raise AppError(422, "ASSIGNMENT_RULE", "Для задания 09.02.07 выберите язык программирования")
        if task_kind == TaskKind.STYLE and language != CodeLanguage.PYTHON:
            raise AppError(422, "ASSIGNMENT_RULE", "Проверка стиля PEP8 доступна только для Python")
        if document_type is not None:
            raise AppError(422, "ASSIGNMENT_RULE", "Тип документа задаётся только для 38.02.01")
        return

    # 38.02.01
    if task_kind != TaskKind.DOCUMENT:
        raise AppError(422, "ASSIGNMENT_RULE", "Для 38.02.01 доступен только тип «document»")
    if document_type is None:
        raise AppError(422, "ASSIGNMENT_RULE", "Выберите тип документа (баланс, счёт-фактура и т. д.)")
    if language is not None:
        raise AppError(422, "ASSIGNMENT_RULE", "Язык программирования не используется для 38.02.01")


def check_tests_for_task(task_kind: TaskKind, tests: Sequence[TestLike]) -> None:
    label = TASK_LABELS[task_kind]

    if task_kind in (TaskKind.STYLE, TaskKind.DOCUMENT):
        if tests:
            raise AppError(422, "TESTS_NOT_ALLOWED", f"Для задания типа «{label}» тесты не используются")
        return

    if not tests:
        raise AppError(422, "TESTS_REQUIRED", "Добавьте хотя бы один тест")

    for number, test in enumerate(tests, start=1):
        if task_kind == TaskKind.STDIO:
            if test.expected_output is None:
                raise AppError(422, "TEST_INVALID", f"Тест {number}: укажите expected_output")
            if test.call_expr:
                raise AppError(422, "TEST_INVALID", f"Тест {number}: для ввода-вывода поле call_expr не используется")
        elif task_kind == TaskKind.UNIT:
            if not test.call_expr:
                raise AppError(422, "TEST_INVALID", f"Тест {number}: укажите call_expr, например solve(2, 3)")
            if test.expected_value is None:
                raise AppError(422, "TEST_INVALID", f"Тест {number}: укажите expected_value (JSON)")
            try:
                json.loads(test.expected_value)
            except ValueError as exc:
                raise AppError(422, "TEST_INVALID", f"Тест {number}: expected_value должен быть JSON") from exc
