"""Расчёт заработной платы: PAY-01…PAY-06 (см. docs/ARCHITECTURE.md, раздел 3.7).

Ставки НДФЛ и страховых взносов берутся из конфигурации (NDFL_RATE, INSURANCE_RATE).
Взносы — расход работодателя, из зарплаты сотрудника не удерживаются.
"""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from app.core.config import settings
from app.services.validation.common import CENT, Checker, Issue, money_eq


def validate_payroll(data: dict[str, Any], today: date) -> list[Issue]:
    checker = Checker(data, today)
    checker.text("period", "PAY-REQ", "Период")
    checker.text("employee_name", "PAY-REQ", "ФИО сотрудника")

    salary = checker.money("salary", "PAY-REQ", "Оклад")
    bonus = checker.money("bonus", "PAY-REQ", "Премия", required=False) or Decimal("0.00")
    ndfl = checker.money("ndfl", "PAY-01", "НДФЛ")
    contributions = checker.money("contributions", "PAY-02", "Страховые взносы")
    to_pay = checker.money("to_pay", "PAY-03", "К выплате")

    deductions: list[Decimal] = []
    for index, row in checker.rows("deductions"):
        name = str(row.get("name") or "").strip()
        amount = checker.money(f"deductions[{index}].amount", "PAY-04", f"Удержание {index + 1}")
        if name and "взнос" in name.lower():
            checker.add("PAY-06", f"deductions[{index}].name", "Страховые взносы не удерживаются из зарплаты")
        if amount is not None:
            deductions.append(amount)

    if salary is None or ndfl is None or to_pay is None:
        return checker.issues

    base = salary + bonus  # начисления: оклад + премия
    for field_name, value in (("salary", salary), ("bonus", bonus), ("ndfl", ndfl)):
        if value < 0:
            checker.add("PAY-05", field_name, "Сумма не может быть отрицательной")
    if any(amount < 0 for amount in deductions):
        checker.add("PAY-05", "deductions", "Удержания не могут быть отрицательными")

    # PAY-01: НДФЛ = (оклад + премия) × ставка.
    expected_ndfl = (base * settings.ndfl_rate).quantize(CENT, rounding=ROUND_HALF_UP)
    if not money_eq(ndfl, expected_ndfl):
        checker.add("PAY-01", "ndfl", f"НДФЛ {ndfl}, ожидалось {expected_ndfl} (ставка {settings.ndfl_rate})")

    # PAY-02: страховые взносы = (оклад + премия) × ставка взносов.
    if contributions is not None:
        expected_contributions = (base * settings.insurance_rate).quantize(CENT, rounding=ROUND_HALF_UP)
        if not money_eq(contributions, expected_contributions):
            checker.add(
                "PAY-02",
                "contributions",
                f"Страховые взносы {contributions}, ожидалось {expected_contributions}",
            )

    # PAY-04: сумма всех удержаний (НДФЛ + прочие) не превышает начислений.
    total_deductions = ndfl + sum(deductions, Decimal("0.00"))
    if total_deductions > base:
        checker.add(
            "PAY-04",
            "deductions",
            f"Сумма удержаний {total_deductions} превышает начисления {base}",
        )

    # PAY-03: к выплате = начисления − все удержания (при отсутствии прочих удержаний — оклад + премия − НДФЛ).
    expected_to_pay = base - total_deductions
    if not money_eq(to_pay, expected_to_pay):
        checker.add("PAY-03", "to_pay", f"К выплате {to_pay}, ожидалось {expected_to_pay}")

    return checker.issues
