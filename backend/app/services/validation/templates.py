"""Схемы форм для конструктора документов: по ним фронтенд строит редактор.

Типы полей: text, date, money, digits, percent, table (с колонками). Ключи полей совпадают
с путями, которые читают валидаторы (например, lines.1110, items[0].net).
"""

from typing import Any

from app.models.enums import DocType
from app.services.validation.balance import BALANCE_LINES


def _field(
    key: str,
    label: str,
    kind: str = "text",
    required: bool = True,
    hint: str | None = None,
    columns: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    return {"key": key, "label": label, "type": kind, "required": required, "hint": hint, "columns": columns or []}


def _column(key: str, label: str, kind: str = "text") -> dict[str, Any]:
    return {"key": key, "label": label, "type": kind}


def _balance_fields(section: str) -> list[dict[str, Any]]:
    return [
        _field(f"lines.{code}", f"{code} — {label}", "money", hint="Итоговые строки вводите вручную, система их сверит")
        for code, label, line_section in BALANCE_LINES
        if line_section == section
    ]


TEMPLATES: dict[DocType, dict[str, Any]] = {
    DocType.BALANCE: {
        "doc_type": DocType.BALANCE.value,
        "title": "Бухгалтерский баланс",
        "description": "Форма баланса: актив должен равняться пассиву, итоги разделов — сходиться с суммами строк.",
        "sections": [
            {
                "title": "Реквизиты",
                "fields": [
                    _field("organization", "Организация"),
                    _field("report_date", "Дата баланса (на отчётную дату)", "date"),
                ],
            },
            {"title": "Актив", "fields": _balance_fields("assets")},
            {"title": "Пассив", "fields": _balance_fields("liabilities")},
        ],
    },
    DocType.INVOICE: {
        "doc_type": DocType.INVOICE.value,
        "title": "Счёт-фактура",
        "description": "НДС = сумма без НДС × ставка; всего = сумма без НДС + НДС.",
        "sections": [
            {
                "title": "Реквизиты",
                "fields": [
                    _field("number", "Номер"),
                    _field("date", "Дата", "date", hint="Не позже текущей даты"),
                    _field("vat_rate", "Ставка НДС, %", "percent", hint="20, 10 или 0"),
                ],
            },
            {
                "title": "Продавец",
                "fields": [
                    _field("seller.name", "Наименование"),
                    _field("seller.inn", "ИНН", "digits", hint="10 цифр (юрлицо) или 12 (ИП)"),
                    _field("seller.kpp", "КПП", "digits", required=False, hint="9 цифр для юрлица; для ИП пусто"),
                ],
            },
            {
                "title": "Покупатель",
                "fields": [
                    _field("buyer.name", "Наименование"),
                    _field("buyer.inn", "ИНН", "digits", required=False),
                    _field("buyer.kpp", "КПП", "digits", required=False),
                ],
            },
            {
                "title": "Позиции",
                "fields": [
                    _field(
                        "items",
                        "Позиции",
                        "table",
                        columns=[_column("name", "Наименование"), _column("net", "Сумма без НДС", "money")],
                    )
                ],
            },
            {
                "title": "Итоги",
                "fields": [
                    _field("net_total", "Сумма без НДС", "money"),
                    _field("vat_amount", "Сумма НДС", "money"),
                    _field("total", "Всего к оплате", "money"),
                    _field("gross_total", "Сумма с НДС (если цены с НДС)", "money", required=False),
                ],
            },
        ],
    },
    DocType.PAYMENT_ORDER: {
        "doc_type": DocType.PAYMENT_ORDER.value,
        "title": "Платёжное поручение",
        "description": "Сумма прописью должна совпадать с суммой цифрами; ИНН/КПП и КБК проверяются по формату.",
        "sections": [
            {
                "title": "Реквизиты",
                "fields": [
                    _field("number", "Номер поручения"),
                    _field("date", "Дата", "date"),
                    _field("amount", "Сумма (цифрами), руб.", "money"),
                    _field("amount_words", "Сумма прописью"),
                    _field("purpose", "Назначение платежа"),
                ],
            },
            {
                "title": "Плательщик",
                "fields": [
                    _field("payer.name", "Наименование"),
                    _field("payer.inn", "ИНН", "digits"),
                    _field("payer.kpp", "КПП", "digits", required=False),
                ],
            },
            {
                "title": "Получатель",
                "fields": [
                    _field("payee.name", "Наименование"),
                    _field("payee.inn", "ИНН", "digits"),
                    _field("payee.kpp", "КПП", "digits", required=False),
                ],
            },
            {
                "title": "Бюджетная классификация",
                "fields": [
                    _field("kbk", "КБК", "digits", hint="20 цифр"),
                    _field("oktmo", "ОКТМО", "digits", required=False, hint="8 или 11 цифр"),
                ],
            },
        ],
    },
    DocType.PAYROLL: {
        "doc_type": DocType.PAYROLL.value,
        "title": "Расчёт заработной платы",
        "description": (
            "НДФЛ = (оклад + премия) × 13%; взносы = (оклад + премия) × ставка; "
            "к выплате = начисления − удержания."
        ),
        "sections": [
            {
                "title": "Сотрудник и период",
                "fields": [
                    _field("period", "Период", hint="Например, 2025-12"),
                    _field("employee_name", "ФИО сотрудника"),
                ],
            },
            {
                "title": "Начисления",
                "fields": [
                    _field("salary", "Оклад", "money"),
                    _field("bonus", "Премия", "money", required=False),
                ],
            },
            {
                "title": "Удержания и выплаты",
                "fields": [
                    _field("ndfl", "НДФЛ", "money"),
                    _field("contributions", "Страховые взносы (расход работодателя)", "money"),
                    _field(
                        "deductions",
                        "Прочие удержания",
                        "table",
                        required=False,
                        columns=[_column("name", "Наименование"), _column("amount", "Сумма", "money")],
                    ),
                    _field("to_pay", "К выплате", "money"),
                ],
            },
        ],
    },
    DocType.ACT: {
        "doc_type": DocType.ACT.value,
        "title": "Акт выполненных работ",
        "description": "Сумма позиции = количество × цена; итого = сумма позиций; дата акта не позже даты подписи.",
        "sections": [
            {
                "title": "Реквизиты",
                "fields": [
                    _field("number", "Номер акта"),
                    _field("act_date", "Дата акта", "date"),
                    _field("signed_date", "Дата подписания", "date", required=False),
                    _field("executor", "Исполнитель"),
                    _field("customer", "Заказчик"),
                ],
            },
            {
                "title": "Работы и услуги",
                "fields": [
                    _field(
                        "rows",
                        "Позиции",
                        "table",
                        columns=[
                            _column("name", "Наименование"),
                            _column("qty", "Количество", "number"),
                            _column("price", "Цена", "money"),
                            _column("amount", "Сумма", "money"),
                        ],
                    ),
                    _field("total", "Итого", "money"),
                ],
            },
        ],
    },
}
