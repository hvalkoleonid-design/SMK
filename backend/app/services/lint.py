"""Проверка стиля PEP8 через flake8.

flake8 выполняет только статический анализ (AST и токены): код студента НЕ запускается.
Поэтому безопасно вызывать его в процессе backend, а не в песочнице Piston.
"""

import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

FLAKE8_FORMAT = "%(row)d:%(col)d:%(code)s:%(text)s"


def lint_python(source: str) -> list[dict[str, Any]]:
    with tempfile.TemporaryDirectory(prefix="lms-lint-") as directory:
        path = Path(directory) / "main.py"
        path.write_text(source, encoding="utf-8")
        try:
            process = subprocess.run(
                [
                    sys.executable,
                    "-m",
                    "flake8",
                    "--isolated",
                    "--max-line-length=79",
                    f"--format={FLAKE8_FORMAT}",
                    str(path),
                ],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
        except subprocess.TimeoutExpired:
            return [{"line": 1, "col": 1, "code": "E000", "message": "Проверка стиля заняла слишком много времени"}]

    issues: list[dict[str, Any]] = []
    for line in process.stdout.splitlines():
        parts = line.split(":", 3)
        if len(parts) != 4 or not parts[0].isdigit():
            continue
        issues.append(
            {
                "line": int(parts[0]),
                "col": int(parts[1]) if parts[1].isdigit() else 0,
                "code": parts[2],
                "message": parts[3].strip(),
            }
        )
    return issues
