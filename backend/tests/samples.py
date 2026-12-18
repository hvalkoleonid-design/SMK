"""Эталонные документы, которые проходят все правила (одна ошибка подменяется в тесте)."""

import copy
from datetime import date
from typing import Any

TODAY = date(2026, 1, 10)

BALANCE_OK: dict[str, Any] = {
    "organization": "ООО «Ромашка»",
    "report_date": "2025-12-31",
    "lines": {
        "1110": 0, "1150": 120000, "1100": 120000,
        "1210": 80000, "1230": 15000, "1250": 45000, "1200": 140000,
        "1600": 260000,
        "1310": 200000, "1370": 60000, "1300": 260000,
        "1410": 0, "1400": 0,
        "1510": 0, "1520": 0, "1500": 0,
        "1700": 260000,
    },
}

INVOICE_OK: dict[str, Any] = {
    "number": "1",
    "date": "2025-12-31",
    "seller": {"name": "ООО «Ромашка»", "inn": "7707083893", "kpp": "770701001"},
    "buyer": {"name": "ООО «Василёк»", "inn": "7707083893", "kpp": "770701001"},
    "vat_rate": 20,
    "items": [{"name": "Консультационные услуги", "net": 1000}],
    "net_total": 1000,
    "vat_amount": 200,
    "total": 1200,
}

PAYMENT_OK: dict[str, Any] = {
    "number": "7",
    "date": "2025-12-31",
    "amount": 123.45,
    "amount_words": "сто двадцать три рубля 45 копеек",
    "payer": {"name": "ООО «Ромашка»", "inn": "7707083893", "kpp": "770701001"},
    "payee": {"name": "УФК по г. Москве", "inn": "7707083893", "kpp": "770701001"},
    "kbk": "18210102010011000110",
    "oktmo": "45380000",
    "purpose": "Оплата консультационных услуг",
}

PAYROLL_OK: dict[str, Any] = {
    "period": "2025-12",
    "employee_name": "Петров Андрей Алексеевич",
    "salary": 50000,
    "bonus": 10000,
    "ndfl": 7800,
    "contributions": 18120,
    "to_pay": 52200,
    "deductions": [],
}

ACT_OK: dict[str, Any] = {
    "number": "1",
    "act_date": "2025-12-31",
    "signed_date": "2025-12-31",
    "executor": "ИП Иванов И. И.",
    "customer": "ООО «Ромашка»",
    "rows": [{"name": "Консультация", "qty": 2, "price": 500, "amount": 1000}],
    "total": 1000,
}


def with_changes(base: dict[str, Any], **changes: Any) -> dict[str, Any]:
    """Копия документа с изменениями (ключи через двойное подчёркивание: lines__1700)."""
    result = copy.deepcopy(base)
    for path, value in changes.items():
        keys = path.split("__")
        target = result
        for key in keys[:-1]:
            target = target[key]
        target[keys[-1]] = value
    return result


def make_inn10(prefix9: str) -> str:
    """Генерирует ИНН юрлица с верной контрольной цифрой (проверка по алгоритму ФНС)."""
    digits = [int(char) for char in prefix9]
    control = sum(d * w for d, w in zip(digits, [2, 4, 10, 3, 5, 9, 4, 6, 8])) % 11 % 10
    return prefix9 + str(control)


def make_inn12(prefix10: str) -> str:
    """Генерирует ИНН ИП с верными двумя контрольными цифрами."""
    digits = [int(char) for char in prefix10]
    control_11 = sum(d * w for d, w in zip(digits, [7, 2, 4, 10, 3, 5, 9, 4, 6, 8])) % 11 % 10
    digits_11 = digits + [control_11]
    control_12 = sum(d * w for d, w in zip(digits_11, [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8])) % 11 % 10
    return prefix10 + str(control_11) + str(control_12)
