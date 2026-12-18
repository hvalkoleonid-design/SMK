"""Бухгалтерский баланс: BAL-01…BAL-08 (см. docs/ARCHITECTURE.md, раздел 3.2)."""

from datetime import date
from decimal import Decimal
from typing import Any

from app.services.validation.common import Checker, Issue, money_eq

# (код строки, название, раздел). Итоги 1100/1200/1300/1400/1500/1600/1700 вводит студент и проверяет.
BALANCE_LINES: tuple[tuple[str, str, str], ...] = (
    ("1110", "Нематериальные активы", "assets"),
    ("1150", "Основные средства", "assets"),
    ("1100", "Итого по разделу I", "assets"),
    ("1210", "Запасы", "assets"),
    ("1230", "Дебиторская задолженность", "assets"),
    ("1250", "Денежные средства", "assets"),
    ("1200", "Итого по разделу II", "assets"),
    ("1600", "БАЛАНС (актив)", "assets"),
    ("1310", "Уставный капитал", "liabilities"),
    ("1370", "Нераспределённая прибыль (непокрытый убыток)", "liabilities"),
    ("1300", "Итого по разделу III", "liabilities"),
    ("1410", "Заёмные средства (долгосрочные)", "liabilities"),
    ("1400", "Итого по разделу IV", "liabilities"),
    ("1510", "Заёмные средства (краткосрочные)", "liabilities"),
    ("1520", "Кредиторская задолженность", "liabilities"),
    ("1500", "Итого по разделу V", "liabilities"),
    ("1700", "БАЛАНС (пассив)", "liabilities"),
)

# Строки, которые могут быть отрицательными: непокрытый убыток (1370).
NEGATIVE_ALLOWED = frozenset({"1370"})


def _sum_check(
    checker: Checker,
    total_code: str,
    values: dict[str, Decimal],
    parts: tuple[str, ...],
    code: str,
) -> None:
    expected = sum((values[part] for part in parts), Decimal("0.00"))
    actual = values[total_code]
    if not money_eq(actual, expected):
        checker.add(
            code,
            f"lines.{total_code}",
            f"Строка {total_code} = {actual}, а сумма строк {' + '.join(parts)} = {expected}",
        )


def validate_balance(data: dict[str, Any], today: date) -> list[Issue]:
    checker = Checker(data, today)
    checker.text("organization", "BAL-01", "Организация")
    report_date = checker.iso_date("report_date", "BAL-08", "Дата баланса")
    if report_date and report_date > today:
        checker.add("BAL-08", "report_date", "Дата баланса не может быть позже текущей даты")

    values: dict[str, Decimal] = {}
    missing = False
    for code, label, _ in BALANCE_LINES:
        value = checker.money(f"lines.{code}", "BAL-01", f"Строка {code} «{label}»")
        if value is None:
            missing = True
        else:
            values[code] = value
    if missing:
        # BAL-01: без всех строк арифметические проверки бессмысленны.
        return checker.issues

    # BAL-02: итоги актива; BAL-03: итоги пассива.
    _sum_check(checker, "1100", values, ("1110", "1150"), "BAL-02")
    _sum_check(checker, "1200", values, ("1210", "1230", "1250"), "BAL-02")
    _sum_check(checker, "1600", values, ("1100", "1200"), "BAL-02")
    _sum_check(checker, "1300", values, ("1310", "1370"), "BAL-03")
    _sum_check(checker, "1400", values, ("1410",), "BAL-03")
    _sum_check(checker, "1500", values, ("1510", "1520"), "BAL-03")
    _sum_check(checker, "1700", values, ("1300", "1400", "1500"), "BAL-03")

    # BAL-04: актив равен пассиву.
    if not money_eq(values["1600"], values["1700"]):
        difference = abs(values["1600"] - values["1700"])
        checker.add(
            "BAL-04",
            "lines.1700",
            f"Актив ({values['1600']}) не равен пассиву ({values['1700']}), разница {difference}",
        )

    # BAL-05: валюта баланса не может быть отрицательной.
    for code in ("1600", "1700"):
        if values[code] < 0:
            checker.add("BAL-05", f"lines.{code}", "Валюта баланса не может быть отрицательной")

    # BAL-06: строки не отрицательны (кроме 1370); итоги баланса проверены в BAL-05.
    for code, label, _ in BALANCE_LINES:
        if code in NEGATIVE_ALLOWED or code in ("1600", "1700"):
            continue
        if values[code] < 0:
            checker.add("BAL-06", f"lines.{code}", f"Строка {code} «{label}» не может быть отрицательной")

    # BAL-07: отрицательная нераспределённая прибыль — предупреждение (убыток).
    if values["1370"] < 0:
        checker.add(
            "BAL-07",
            "lines.1370",
            "Отрицательная нераспределённая прибыль означает непокрытый убыток",
            "warning",
        )
    return checker.issues
