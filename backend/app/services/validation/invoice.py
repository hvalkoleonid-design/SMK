"""Счёт-фактура: INV-01…INV-08 (см. docs/ARCHITECTURE.md, раздел 3.3)."""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from app.services.validation.common import CENT, Checker, Issue, check_inn, check_kpp, money_eq

VAT_RATES = (Decimal("20"), Decimal("10"), Decimal("0"))


def validate_invoice(data: dict[str, Any], today: date) -> list[Issue]:
    checker = Checker(data, today)

    checker.text("number", "INV-REQ", "Номер счёт-фактуры")
    doc_date = checker.iso_date("date", "INV-06", "Дата")
    if doc_date and doc_date > today:
        checker.add("INV-06", "date", "Дата счёт-фактуры не может быть позже текущей даты")

    # Продавец (поставщик): ИНН/КПП обязательны и проверяются строго.
    checker.text("seller.name", "INV-REQ", "Продавец: наименование")
    seller_inn = check_inn(checker, "seller.inn", "ИНН продавца", "INV-04")
    check_kpp(checker, "seller.kpp", seller_inn, "КПП продавца", "INV-05")

    # Покупатель: только предупреждения, чтобы не блокировать работу студента.
    checker.text("buyer.name", "INV-REQ", "Покупатель: наименование")
    buyer_inn = check_inn(checker, "buyer.inn", "ИНН покупателя", "INV-08", severity="warning")
    check_kpp(checker, "buyer.kpp", buyer_inn, "КПП покупателя", "INV-08", severity="warning")

    rate = checker.decimal("vat_rate", "INV-01", "Ставка НДС")
    if rate is not None and rate not in VAT_RATES:
        checker.add("INV-01", "vat_rate", "Ставка НДС должна быть 20%, 10% или 0%")

    net = checker.money("net_total", "INV-07", "Сумма без НДС")
    vat = checker.money("vat_amount", "INV-01", "Сумма НДС")
    total = checker.money("total", "INV-03", "Всего к оплате")
    gross = checker.money("gross_total", "INV-02", "Сумма с НДС", required=False)

    rows = checker.rows("items")
    if not rows:
        checker.add("INV-07", "items", "Добавьте хотя бы одну позицию")
    items_sum = Decimal("0.00")
    items_complete = bool(rows)
    for index, _ in rows:
        item_net = checker.money(f"items[{index}].net", "INV-07", f"Позиция {index + 1}: сумма без НДС")
        if item_net is None:
            items_complete = False
        else:
            items_sum += item_net
    if net is not None and items_complete and not money_eq(net, items_sum):
        checker.add("INV-07", "net_total", f"Сумма без НДС {net} не равна сумме позиций {items_sum}")

    # INV-01: НДС = сумма без НДС × ставка.
    if net is not None and vat is not None and rate in VAT_RATES:
        expected_vat = (net * rate / Decimal("100")).quantize(CENT, rounding=ROUND_HALF_UP)
        if not money_eq(vat, expected_vat):
            checker.add(
                "INV-01",
                "vat_amount",
                f"Сумма НДС {vat}, ожидалось {expected_vat} ({rate}% от {net})",
            )

    # INV-02: если указана сумма с НДС, НДС = сумма × ставка / (100 + ставка), то есть 20/120 при 20%.
    if gross is not None and vat is not None and rate is not None and rate > 0:
        expected_from_gross = (gross * rate / (Decimal("100") + rate)).quantize(CENT, rounding=ROUND_HALF_UP)
        if not money_eq(vat, expected_from_gross):
            checker.add(
                "INV-02",
                "vat_amount",
                f"При сумме с НДС {gross} НДС должен быть {expected_from_gross}",
            )

    # INV-03: всего к оплате = сумма без НДС + НДС.
    if net is not None and vat is not None and total is not None and not money_eq(total, net + vat):
        checker.add("INV-03", "total", f"Всего к оплате {total}, ожидалось {net + vat}")

    return checker.issues
