"""Платёжное поручение: PP-01…PP-07 (см. docs/ARCHITECTURE.md, раздел 3.4)."""

import re
from datetime import date
from typing import Any

from app.services.validation.common import (
    Checker,
    Issue,
    amount_to_words_rub,
    check_inn,
    check_kpp,
    kbk_is_valid,
    normalize_words,
)


def validate_payment_order(data: dict[str, Any], today: date) -> list[Issue]:
    checker = Checker(data, today)

    checker.text("number", "PP-REQ", "Номер поручения")
    doc_date = checker.iso_date("date", "PP-06", "Дата")
    if doc_date and doc_date > today:
        checker.add("PP-06", "date", "Дата платёжного поручения не может быть позже текущей даты")

    amount = checker.money("amount", "PP-05", "Сумма")
    if amount is not None and amount <= 0:
        checker.add("PP-05", "amount", "Сумма платежа должна быть больше нуля")

    # PP-01: сумма прописью должна соответствовать сумме цифрами.
    words = checker.text("amount_words", "PP-01", "Сумма прописью")
    if amount is not None and amount > 0 and words is not None:
        expected = amount_to_words_rub(amount)
        if normalize_words(words) != normalize_words(expected):
            checker.add(
                "PP-01",
                "amount_words",
                f"Сумма прописью не соответствует сумме цифрами. Ожидалось: «{expected}»",
            )

    # PP-02 (ИНН и контрольные цифры), PP-03 (КПП) — для плательщика и получателя.
    for side, label in (("payer", "Плательщик"), ("payee", "Получатель")):
        checker.text(f"{side}.name", "PP-REQ", f"{label}: наименование")
        inn = check_inn(checker, f"{side}.inn", f"ИНН ({label.lower()})", "PP-02")
        check_kpp(checker, f"{side}.kpp", inn, f"КПП ({label.lower()})", "PP-03")

    # PP-04: КБК — ровно 20 цифр; набор из нулей — предупреждение.
    kbk = checker.text("kbk", "PP-04", "КБК")
    if kbk is not None:
        if not kbk_is_valid(kbk):
            checker.add("PP-04", "kbk", "КБК — ровно 20 цифр")
        elif set(kbk) == {"0"}:
            checker.add("PP-04", "kbk", "КБК не может состоять только из нулей", "warning")

    # PP-07: ОКТМО — 8 или 11 цифр, предупреждение.
    oktmo = checker.text("oktmo", "PP-07", "ОКТМО", required=False)
    if oktmo is not None and not re.fullmatch(r"\d{8}|\d{11}", oktmo):
        checker.add("PP-07", "oktmo", "ОКТМО — 8 или 11 цифр", "warning")

    checker.text("purpose", "PP-REQ", "Назначение платежа")
    return checker.issues
