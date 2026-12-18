"""Общие инструменты проверки бухгалтерских документов.

Все суммы — Decimal, округление до копеек, допуск на округление 0.01. Никаких float.
Каждый валидатор собирает Issue(code, field, message, severity); field — путь к полю
(например, "rows[2].amount"), по нему фронтенд подсвечивает ошибку в форме.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, Literal

from num2words import num2words

TOLERANCE = Decimal("0.01")
CENT = Decimal("0.01")

Severity = Literal["error", "warning"]
_PATH_TOKEN = re.compile(r"([^.\[\]]+)|\[(\d+)\]")


@dataclass(frozen=True)
class Issue:
    code: str
    field: str
    message: str
    severity: Severity = "error"

    def to_dict(self) -> dict[str, str]:
        return {"field": self.field, "code": self.code, "severity": self.severity, "message": self.message}


class Checker:
    """Оболочка над данными документа: безопасное чтение полей и накопление ошибок."""

    def __init__(self, data: dict[str, Any], today: date) -> None:
        self.data = data
        self.today = today
        self.issues: list[Issue] = []

    def add(self, code: str, field: str, message: str, severity: Severity = "error") -> None:
        self.issues.append(Issue(code, field, message, severity))

    def value(self, path: str) -> Any:
        current: Any = self.data
        for key, index in _PATH_TOKEN.findall(path):
            if index:
                if isinstance(current, list) and int(index) < len(current):
                    current = current[int(index)]
                else:
                    return None
            elif isinstance(current, dict):
                current = current.get(key)
            else:
                return None
        return current

    def _is_empty(self, raw: Any) -> bool:
        return raw is None or (isinstance(raw, str) and not raw.strip())

    def text(self, path: str, code: str, label: str, required: bool = True) -> str | None:
        raw = self.value(path)
        if self._is_empty(raw):
            if required:
                self.add(code, path, f"Заполните поле «{label}»")
            return None
        return str(raw).strip()

    def decimal(self, path: str, code: str, label: str, required: bool = True) -> Decimal | None:
        raw = self.value(path)
        if self._is_empty(raw):
            if required:
                self.add(code, path, f"Заполните поле «{label}»")
            return None
        try:
            value = Decimal(str(raw).replace(" ", "").replace(",", "."))
        except InvalidOperation:
            value = None
        if value is None or not value.is_finite():
            self.add(code, path, f"«{label}»: введите число")
            return None
        return value

    def money(self, path: str, code: str, label: str, required: bool = True) -> Decimal | None:
        value = self.decimal(path, code, label, required)
        return None if value is None else value.quantize(CENT, rounding=ROUND_HALF_UP)

    def iso_date(self, path: str, code: str, label: str, required: bool = True) -> date | None:
        raw = self.text(path, code, label, required)
        if raw is None:
            return None
        try:
            return date.fromisoformat(raw)
        except ValueError:
            self.add(code, path, f"«{label}»: укажите дату в формате ГГГГ-ММ-ДД")
            return None

    def rows(self, path: str) -> list[tuple[int, dict[str, Any]]]:
        raw = self.value(path)
        if not isinstance(raw, list):
            return []
        return [(index, row) for index, row in enumerate(raw) if isinstance(row, dict)]


def money_eq(first: Decimal, second: Decimal) -> bool:
    return abs(first - second) <= TOLERANCE


def inn_is_valid(inn: str) -> bool:
    """Контрольные цифры ИНН: 10 знаков (юрлицо) и 12 знаков (ИП/физлицо)."""
    if not inn.isdigit():
        return False
    digits = [int(char) for char in inn]
    if len(inn) == 10:
        control = sum(d * w for d, w in zip(digits[:9], [2, 4, 10, 3, 5, 9, 4, 6, 8])) % 11 % 10
        return control == digits[9]
    if len(inn) == 12:
        control_11 = sum(d * w for d, w in zip(digits[:10], [7, 2, 4, 10, 3, 5, 9, 4, 6, 8])) % 11 % 10
        control_12 = sum(d * w for d, w in zip(digits[:11], [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8])) % 11 % 10
        return control_11 == digits[10] and control_12 == digits[11]
    return False


def kpp_is_valid(kpp: str) -> bool:
    return re.fullmatch(r"\d{9}", kpp) is not None


def kbk_is_valid(kbk: str) -> bool:
    return re.fullmatch(r"\d{20}", kbk) is not None


def check_inn(
    checker: Checker,
    path: str,
    label: str,
    code: str,
    required: bool = True,
    severity: Severity = "error",
) -> str | None:
    raw = checker.text(path, code, label, required=required)
    if raw is None:
        return None
    if not raw.isdigit() or len(raw) not in (10, 12):
        checker.add(code, path, f"{label}: ИНН — 10 цифр (юрлицо) или 12 цифр (ИП)", severity)
        return None
    if not inn_is_valid(raw):
        checker.add("INN-CHECKSUM", path, f"{label}: неверная контрольная цифра ИНН", severity)
    return raw


def check_kpp(
    checker: Checker,
    path: str,
    inn: str | None,
    label: str,
    code: str,
    severity: Severity = "error",
) -> None:
    """КПП: для юрлица (ИНН 10) обязателен и содержит ровно 9 цифр; для ИП (ИНН 12) не заполняется."""
    if inn is None:
        return  # ИНН уже отмечен ошибкой
    kpp = checker.text(path, code, label, required=False)
    if len(inn) == 10:
        if kpp is None:
            checker.add(code, path, f"{label}: для юрлица КПП обязателен (9 цифр)", severity)
        elif not kpp_is_valid(kpp):
            checker.add(code, path, f"{label}: КПП — ровно 9 цифр", severity)
    elif kpp:
        checker.add(code, path, f"{label}: для ИП (ИНН из 12 цифр) КПП не заполняется", severity)


def plural_ru(number: int, forms: tuple[str, str, str]) -> str:
    """Склонение: forms = (1 рубль, 2 рубля, 5 рублей)."""
    last_two = abs(number) % 100
    if 11 <= last_two <= 19:
        return forms[2]
    last = last_two % 10
    if last == 1:
        return forms[0]
    if 2 <= last <= 4:
        return forms[1]
    return forms[2]


def amount_to_words_rub(amount: Decimal) -> str:
    """Сумма прописью: «сто двадцать три рубля 45 копеек» (копейки — цифрами, как в платёжках)."""
    cents = int((amount * 100).to_integral_value(rounding=ROUND_HALF_UP))
    rubles, kopecks = divmod(cents, 100)
    words = num2words(rubles, lang="ru")
    rubles_word = plural_ru(rubles, ("рубль", "рубля", "рублей"))
    kopecks_word = plural_ru(kopecks, ("копейка", "копейки", "копеек"))
    return f"{words} {rubles_word} {kopecks:02d} {kopecks_word}"


def normalize_words(text: str) -> str:
    """Нормализация для сравнения текста: регистр, ё/е, пунктуация и лишние пробелы не важны."""
    cleaned = re.sub(r"[^\w\s]", " ", text.lower().replace("ё", "е"))
    return " ".join(cleaned.split())
