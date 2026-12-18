"""Акт выполненных работ: ACT-01…ACT-05 (см. docs/ARCHITECTURE.md, раздел 3.8)."""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from app.services.validation.common import CENT, Checker, Issue, money_eq


def validate_act(data: dict[str, Any], today: date) -> list[Issue]:
    checker = Checker(data, today)

    checker.text("number", "ACT-REQ", "Номер акта")
    act_date = checker.iso_date("act_date", "ACT-03", "Дата акта")
    signed_date = checker.iso_date("signed_date", "ACT-03", "Дата подписания", required=False)
    checker.text("executor", "ACT-REQ", "Исполнитель")
    checker.text("customer", "ACT-REQ", "Заказчик")

    rows = checker.rows("rows")
    if not rows:
        checker.add("ACT-REQ", "rows", "Добавьте хотя бы одну позицию")

    total_sum = Decimal("0.00")
    complete = bool(rows)
    for index, _ in rows:
        number = index + 1
        checker.text(f"rows[{index}].name", "ACT-REQ", f"Позиция {number}: наименование")
        qty = checker.decimal(f"rows[{index}].qty", "ACT-05", f"Позиция {number}: количество")
        price = checker.money(f"rows[{index}].price", "ACT-05", f"Позиция {number}: цена")
        amount = checker.money(f"rows[{index}].amount", "ACT-01", f"Позиция {number}: сумма")

        if qty is not None and qty <= 0:
            checker.add("ACT-05", f"rows[{index}].qty", "Количество должно быть больше нуля")
        if price is not None and price < 0:
            checker.add("ACT-05", f"rows[{index}].price", "Цена не может быть отрицательной")

        # ACT-01: количество × цена = сумма позиции.
        if qty is not None and price is not None and amount is not None:
            expected = (qty * price).quantize(CENT, rounding=ROUND_HALF_UP)
            if not money_eq(amount, expected):
                checker.add(
                    "ACT-01",
                    f"rows[{index}].amount",
                    f"Количество × цена = {expected}, указано {amount}",
                )

        if amount is None:
            complete = False
        else:
            total_sum += amount

    # ACT-02: итого = сумма всех позиций.
    total = checker.money("total", "ACT-02", "Итого")
    if complete and total is not None and not money_eq(total, total_sum):
        checker.add("ACT-02", "total", f"Итого {total}, сумма позиций {total_sum}")

    # ACT-03: дата акта не позже даты подписания (если подписания нет — не позже сегодня).
    if act_date is not None:
        if signed_date is not None and act_date > signed_date:
            checker.add("ACT-03", "act_date", "Дата акта не может быть позже даты подписания")
        elif signed_date is None and act_date > today:
            checker.add("ACT-03", "act_date", "Дата акта не может быть позже текущей даты")
    if signed_date is not None and signed_date > today:
        checker.add("ACT-03", "signed_date", "Дата подписания не может быть позже текущей даты")

    return checker.issues
