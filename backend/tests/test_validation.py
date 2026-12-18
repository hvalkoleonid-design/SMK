"""Правила проверки документов 38.02.01 (раздел 3 документации).

Для каждого документа: эталон проходит, и отдельные тесты ловят конкретные нарушения.
"""

from decimal import Decimal

from app.models.enums import DocType
from app.services.validation.common import amount_to_words_rub, inn_is_valid
from app.services.validation.registry import validate_document
from tests.samples import (
    ACT_OK,
    BALANCE_OK,
    INVOICE_OK,
    PAYMENT_OK,
    PAYROLL_OK,
    TODAY,
    make_inn10,
    make_inn12,
    with_changes,
)


def _check(doc_type: DocType, data: dict) -> dict:
    return validate_document(doc_type, data, today=TODAY)


def _codes(result: dict, severity: str = "error") -> set[str]:
    return {issue["code"] for issue in result["issues"] if issue["severity"] == severity}


def _fields(result: dict, code: str) -> set[str]:
    return {issue["field"] for issue in result["issues"] if issue["code"] == code}


# --- ИНН, сумма прописью ---------------------------------------------------

def test_inn_control_digits_for_legal_entity_and_entrepreneur():
    assert inn_is_valid("7707083893")  # ПАО «Сбербанк»
    assert not inn_is_valid("7707083894")
    assert inn_is_valid(make_inn12("5001007321"))
    assert not inn_is_valid("12345")
    assert not inn_is_valid("abcdefghij")


def test_amount_to_words_matches_russian_forms():
    assert amount_to_words_rub(Decimal("123.45")) == "сто двадцать три рубля 45 копеек"
    assert amount_to_words_rub(Decimal("1000")) == "одна тысяча рублей 00 копеек"
    assert amount_to_words_rub(Decimal("21.01")) == "двадцать один рубль 01 копейка"


# --- Бухгалтерский баланс ---------------------------------------------------

def test_balance_reference_document_is_valid():
    result = _check(DocType.BALANCE, BALANCE_OK)
    assert result["valid"] is True
    assert result["errors_count"] == 0


def test_balance_assets_must_equal_liabilities():
    broken = with_changes(BALANCE_OK, lines__1700=250000)
    result = _check(DocType.BALANCE, broken)
    assert result["valid"] is False
    assert "BAL-04" in _codes(result)


def test_balance_totals_must_match_section_sums():
    broken = with_changes(BALANCE_OK, lines__1100=999999)
    assert "BAL-02" in _codes(_check(DocType.BALANCE, broken))


def test_balance_required_lines_are_checked():
    lines = dict(BALANCE_OK["lines"])
    del lines["1410"]
    result = _check(DocType.BALANCE, with_changes(BALANCE_OK, lines=lines))
    assert "BAL-01" in _codes(result)
    assert "lines.1410" in _fields(result, "BAL-01")


def test_balance_negative_asset_line_is_error():
    result = _check(DocType.BALANCE, with_changes(BALANCE_OK, lines__1150=-5))
    assert "BAL-06" in _codes(result)


def test_balance_currency_cannot_be_negative():
    result = _check(DocType.BALANCE, with_changes(BALANCE_OK, lines__1600=-1, lines__1700=-1))
    assert "BAL-05" in _codes(result)


def test_negative_retained_earnings_is_only_a_warning():
    data = with_changes(
        BALANCE_OK,
        lines__1150=50000, lines__1100=50000, lines__1200=140000, lines__1600=190000,
        lines__1310=200000, lines__1370=-10000, lines__1300=190000, lines__1700=190000,
    )
    result = _check(DocType.BALANCE, data)
    assert result["valid"] is True
    assert "BAL-07" in _codes(result, severity="warning")


# --- Счёт-фактура ----------------------------------------------------------

def test_invoice_reference_document_is_valid():
    result = _check(DocType.INVOICE, INVOICE_OK)
    assert result["valid"] is True, result["issues"]


def test_invoice_vat_must_be_twenty_percent_of_net():
    result = _check(DocType.INVOICE, with_changes(INVOICE_OK, vat_amount=150))
    assert "INV-01" in _codes(result)
    assert "vat_amount" in _fields(result, "INV-01")


def test_invoice_total_must_equal_net_plus_vat():
    result = _check(DocType.INVOICE, with_changes(INVOICE_OK, total=1500))
    assert "INV-03" in _codes(result)


def test_invoice_gross_price_uses_twenty_over_one_hundred_twenty():
    data = with_changes(INVOICE_OK, gross_total=1200, vat_amount=200)
    assert "INV-02" not in _codes(_check(DocType.INVOICE, data))
    wrong = with_changes(INVOICE_OK, gross_total=1200, vat_amount=180)
    assert "INV-02" in _codes(_check(DocType.INVOICE, wrong))


def test_invoice_supplier_inn_length_and_checksum():
    short = _check(DocType.INVOICE, with_changes(INVOICE_OK, seller__inn="12345678901"))
    assert "INV-04" in _codes(short)
    checksum = _check(DocType.INVOICE, with_changes(INVOICE_OK, seller__inn="7707083894"))
    assert "INN-CHECKSUM" in _codes(checksum)


def test_invoice_kpp_for_legal_entity_must_have_nine_digits():
    result = _check(DocType.INVOICE, with_changes(INVOICE_OK, seller__kpp="77070100"))
    assert "INV-05" in _codes(result)


def test_invoice_entrepreneur_must_not_have_kpp():
    entrepreneur = make_inn12("5001007321")
    with_kpp = _check(DocType.INVOICE, with_changes(INVOICE_OK, seller__inn=entrepreneur, seller__kpp="500101001"))
    assert "INV-05" in _codes(with_kpp)
    without_kpp = _check(DocType.INVOICE, with_changes(INVOICE_OK, seller__inn=entrepreneur, seller__kpp=""))
    assert "INV-05" not in _codes(without_kpp)


def test_invoice_date_cannot_be_in_future():
    result = _check(DocType.INVOICE, with_changes(INVOICE_OK, date="2030-01-01"))
    assert "INV-06" in _codes(result)


def test_invoice_items_must_sum_to_net_total():
    result = _check(DocType.INVOICE, with_changes(INVOICE_OK, items=[{"name": "A", "net": 400}]))
    assert "INV-07" in _codes(result)


def test_invoice_buyer_problems_are_warnings():
    result = _check(DocType.INVOICE, with_changes(INVOICE_OK, buyer__inn="123"))
    assert "INV-08" in _codes(result, severity="warning")
    assert result["valid"] is True


# --- Платёжное поручение ---------------------------------------------------

def test_payment_order_reference_document_is_valid():
    result = _check(DocType.PAYMENT_ORDER, PAYMENT_OK)
    assert result["valid"] is True, result["issues"]


def test_payment_order_amount_words_must_match_digits():
    result = _check(DocType.PAYMENT_ORDER, with_changes(PAYMENT_OK, amount_words="сто рублей"))
    assert "PP-01" in _codes(result)
    message = next(issue["message"] for issue in result["issues"] if issue["code"] == "PP-01")
    assert "сто двадцать три рубля 45 копеек" in message


def test_payment_order_amount_words_ignore_case_and_yo():
    data = with_changes(PAYMENT_OK, amount_words="Сто двадцать три рубля 45 копеек.")
    assert "PP-01" not in _codes(_check(DocType.PAYMENT_ORDER, data))


def test_payment_order_kbk_must_have_twenty_digits():
    result = _check(DocType.PAYMENT_ORDER, with_changes(PAYMENT_OK, kbk="1821010201001100011"))
    assert "PP-04" in _codes(result)


def test_payment_order_payer_inn_checksum():
    result = _check(DocType.PAYMENT_ORDER, with_changes(PAYMENT_OK, payer__inn="7707083894"))
    assert "INN-CHECKSUM" in _codes(result)


def test_payment_order_kpp_format():
    result = _check(DocType.PAYMENT_ORDER, with_changes(PAYMENT_OK, payee__kpp="12345"))
    assert "PP-03" in _codes(result)


def test_payment_order_amount_must_be_positive():
    result = _check(DocType.PAYMENT_ORDER, with_changes(PAYMENT_OK, amount=0))
    assert "PP-05" in _codes(result)


# --- Расчёт зарплаты -------------------------------------------------------

def test_payroll_reference_document_is_valid():
    result = _check(DocType.PAYROLL, PAYROLL_OK)
    assert result["valid"] is True, result["issues"]


def test_payroll_ndfl_is_thirteen_percent_of_accruals():
    result = _check(DocType.PAYROLL, with_changes(PAYROLL_OK, ndfl=7000))
    assert "PAY-01" in _codes(result)


def test_payroll_contributions_rate():
    result = _check(DocType.PAYROLL, with_changes(PAYROLL_OK, contributions=15000))
    assert "PAY-02" in _codes(result)


def test_payroll_net_pay_formula():
    result = _check(DocType.PAYROLL, with_changes(PAYROLL_OK, to_pay=60000))
    assert "PAY-03" in _codes(result)


def test_payroll_deductions_cannot_exceed_accruals():
    data = with_changes(PAYROLL_OK, deductions=[{"name": "Алименты", "amount": 70000}])
    assert "PAY-04" in _codes(_check(DocType.PAYROLL, data))


def test_payroll_contributions_are_not_withheld_from_salary():
    data = with_changes(PAYROLL_OK, deductions=[{"name": "Страховые взносы", "amount": 18120}])
    assert "PAY-06" in _codes(_check(DocType.PAYROLL, data))


def test_payroll_negative_amounts_are_rejected():
    assert "PAY-05" in _codes(_check(DocType.PAYROLL, with_changes(PAYROLL_OK, salary=-1)))


# --- Акт выполненных работ -------------------------------------------------

def test_act_reference_document_is_valid():
    result = _check(DocType.ACT, ACT_OK)
    assert result["valid"] is True, result["issues"]


def test_act_row_amount_equals_qty_times_price():
    data = with_changes(ACT_OK, rows=[{"name": "Консультация", "qty": 2, "price": 500, "amount": 1400}])
    result = _check(DocType.ACT, data)
    assert "ACT-01" in _codes(result)
    assert "rows[0].amount" in _fields(result, "ACT-01")


def test_act_total_equals_sum_of_rows():
    result = _check(DocType.ACT, with_changes(ACT_OK, total=900))
    assert "ACT-02" in _codes(result)


def test_act_date_not_after_signature_date():
    result = _check(DocType.ACT, with_changes(ACT_OK, act_date="2026-01-05", signed_date="2026-01-01"))
    assert "ACT-03" in _codes(result)


def test_act_quantity_must_be_positive():
    data = with_changes(ACT_OK, rows=[{"name": "X", "qty": 0, "price": 500, "amount": 0}], total=0)
    assert "ACT-05" in _codes(_check(DocType.ACT, data))


def test_act_requires_at_least_one_row():
    result = _check(DocType.ACT, with_changes(ACT_OK, rows=[]))
    assert "ACT-REQ" in _codes(result)


# --- Общее ---------------------------------------------------------------

def test_non_dict_payload_is_reported_as_missing_fields():
    result = validate_document(DocType.BALANCE, None, today=TODAY)
    assert result["valid"] is False
    assert "BAL-01" in _codes(result)


def test_make_inn10_produces_valid_numbers():
    assert inn_is_valid(make_inn10("770708389"))
