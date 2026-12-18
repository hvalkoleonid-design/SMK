"""Реестр валидаторов: тип документа → функция проверки. Единая точка входа для API."""

from collections.abc import Callable
from datetime import date
from typing import Any

from app.models.enums import DocType
from app.services.validation.act import validate_act
from app.services.validation.balance import validate_balance
from app.services.validation.common import Issue
from app.services.validation.invoice import validate_invoice
from app.services.validation.payment_order import validate_payment_order
from app.services.validation.payroll import validate_payroll

Validator = Callable[[dict[str, Any], date], list[Issue]]

VALIDATORS: dict[DocType, Validator] = {
    DocType.BALANCE: validate_balance,
    DocType.INVOICE: validate_invoice,
    DocType.PAYMENT_ORDER: validate_payment_order,
    DocType.PAYROLL: validate_payroll,
    DocType.ACT: validate_act,
}


def validate_document(doc_type: DocType, data: Any, today: date | None = None) -> dict[str, Any]:
    """Проверяет документ и возвращает отчёт: valid, счётчики и список замечаний."""
    payload = data if isinstance(data, dict) else {}
    issues = VALIDATORS[doc_type](payload, today or date.today())
    errors = [issue for issue in issues if issue.severity == "error"]
    return {
        "valid": not errors,
        "errors_count": len(errors),
        "warnings_count": len(issues) - len(errors),
        "issues": [issue.to_dict() for issue in issues],
    }
