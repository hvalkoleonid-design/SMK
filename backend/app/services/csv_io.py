"""CSV для импорта студентов и экспорта журнала.

Excel в русской локали часто сохраняет CSV в cp1251 и с разделителем «;»,
поэтому импорт понимает оба варианта.
"""

import csv
import io
from collections.abc import Sequence


def decode_text(raw: bytes) -> str:
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1251", errors="replace")


def detect_delimiter(text: str) -> str:
    first_line = text.split("\n", 1)[0]
    return ";" if first_line.count(";") >= first_line.count(",") else ","


def parse_csv(text: str) -> list[list[str]]:
    return list(csv.reader(io.StringIO(text), delimiter=detect_delimiter(text)))


def build_csv(rows: Sequence[Sequence[object]]) -> bytes:
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";")
    writer.writerows(rows)
    # BOM нужен, чтобы Excel правильно открыл кириллицу.
    return buffer.getvalue().encode("utf-8-sig")
