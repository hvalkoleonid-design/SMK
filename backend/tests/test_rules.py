"""Юнит-тесты чистых правил согласованности (без обращения к БД через API)."""

import pytest

from app.core.errors import AppError
from app.models.enums import CodeLanguage, DocType, MaterialKind, SpecialtyCode, TaskKind
from app.services.rules import check_assignment_fields, check_material_fields, check_tests_for_task
from app.schemas.content import TestCaseIn as TestInput


def _test(**kwargs) -> TestInput:
    return TestInput(**kwargs)


def test_stdio_test_requires_expected_output():
    with pytest.raises(AppError) as info:
        check_tests_for_task(TaskKind.STDIO, [_test(stdin="1")])
    assert info.value.code == "TEST_INVALID"


def test_unit_test_requires_json_expected_value():
    with pytest.raises(AppError):
        check_tests_for_task(TaskKind.UNIT, [_test(call_expr="solve(1)", expected_value="not json")])

    check_tests_for_task(TaskKind.UNIT, [_test(call_expr="solve(1)", expected_value='{"a": 1}')])


def test_tests_are_required_for_stdio_and_unit():
    with pytest.raises(AppError) as info:
        check_tests_for_task(TaskKind.STDIO, [])
    assert info.value.code == "TESTS_REQUIRED"


def test_style_and_document_do_not_accept_tests():
    check_tests_for_task(TaskKind.STYLE, [])
    check_tests_for_task(TaskKind.DOCUMENT, [])
    with pytest.raises(AppError):
        check_tests_for_task(TaskKind.DOCUMENT, [_test(expected_output="x")])


def test_python_only_for_style_check():
    with pytest.raises(AppError):
        check_assignment_fields(SpecialtyCode.IS_09, TaskKind.STYLE, CodeLanguage.CPP, None)
    check_assignment_fields(SpecialtyCode.IS_09, TaskKind.STYLE, CodeLanguage.PYTHON, None)


def test_economics_requires_document_type_and_no_language():
    with pytest.raises(AppError):
        check_assignment_fields(SpecialtyCode.ECON_38, TaskKind.DOCUMENT, None, None)
    with pytest.raises(AppError):
        check_assignment_fields(SpecialtyCode.ECON_38, TaskKind.DOCUMENT, CodeLanguage.PYTHON, DocType.ACT)
    with pytest.raises(AppError):
        check_assignment_fields(SpecialtyCode.ECON_38, TaskKind.STDIO, None, DocType.ACT)
    check_assignment_fields(SpecialtyCode.ECON_38, TaskKind.DOCUMENT, None, DocType.ACT)


def test_programming_requires_language_and_no_document_type():
    with pytest.raises(AppError):
        check_assignment_fields(SpecialtyCode.IS_09, TaskKind.STDIO, None, None)
    with pytest.raises(AppError):
        check_assignment_fields(SpecialtyCode.IS_09, TaskKind.STDIO, CodeLanguage.PYTHON, DocType.ACT)


def test_lecture_and_video_material_rules():
    with pytest.raises(AppError):
        check_material_fields(MaterialKind.LECTURE, "   ", None)
    with pytest.raises(AppError):
        check_material_fields(MaterialKind.VIDEO, None, None)
    with pytest.raises(AppError):
        check_material_fields(MaterialKind.VIDEO, None, "ftp://example.com/v.mp4")
    check_material_fields(MaterialKind.VIDEO, None, "https://example.com/v.mp4")
    check_material_fields(MaterialKind.PRACTICE, None, None)
