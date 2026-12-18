"""Статическая политика для кода студентов: запрет системных вызовов и обходов песочницы.

Это первый барьер и понятная обратная связь студенту (код до Piston не отправляется).
Главная защита — изоляция Piston: отдельный непривилегированный пользователь, без сети,
лимиты CPU, памяти и процессов. Denylist можно обойти, поэтому полагаться только на него нельзя.
"""

import ast
import re
from dataclasses import dataclass
from typing import Any

from app.core.config import settings
from app.models.enums import CodeLanguage


@dataclass(frozen=True)
class Violation:
    line: int | None
    rule: str
    message: str

    def to_dict(self) -> dict[str, Any]:
        return {"line": self.line, "rule": self.rule, "message": self.message}


PY_FORBIDDEN_MODULES = frozenset(
    {
        "os", "sys", "subprocess", "socket", "shutil", "ctypes", "importlib", "multiprocessing",
        "pathlib", "builtins", "signal", "resource", "threading", "asyncio", "http", "urllib",
        "requests", "pickle", "marshal", "shelve", "glob", "tempfile", "pty", "fcntl", "select",
        "ssl", "inspect", "gc", "code", "codeop", "runpy", "io",
    }
)
PY_FORBIDDEN_CALLS = frozenset(
    {
        "eval", "exec", "compile", "__import__", "open", "breakpoint",
        "globals", "locals", "vars", "getattr", "setattr", "delattr",
    }
)

CPP_RULES: tuple[tuple[re.Pattern[str], str, str], ...] = tuple(
    (re.compile(pattern), rule, message)
    for pattern, rule, message in (
        (r"\bsystem\s*\(", "CPP_CALL", "Вызов system() запрещён"),
        (r"\bpopen\s*\(", "CPP_CALL", "Вызов popen() запрещён"),
        (r"\bfork\s*\(", "CPP_CALL", "Вызов fork() запрещён"),
        (r"\bexec(?:l|le|lp|lpe|v|ve|vp|vpe)?\s*\(", "CPP_CALL", "Семейство exec*() запрещено"),
        (r"\bdlopen\s*\(", "CPP_CALL", "Вызов dlopen() запрещён"),
        (r"\bsocket\s*\(", "CPP_CALL", "Создание сокетов запрещено"),
        (
            r"#\s*include\s*[<\"](?:unistd\.h|dlfcn\.h|spawn\.h|sys/[^>\"]*|netinet/[^>\"]*"
            r"|arpa/[^>\"]*|fstream|filesystem|thread|process\.h)[>\"]",
            "CPP_INCLUDE",
            "Подключение системного заголовка запрещено",
        ),
        (r"\b(?:ifstream|ofstream|fstream)\b", "CPP_FILE", "Работа с файлами запрещена"),
        (r"\b__asm__\b|\basm\s*\(", "CPP_ASM", "Ассемблерные вставки запрещены"),
    )
)

JS_RULES: tuple[tuple[re.Pattern[str], str, str], ...] = tuple(
    (re.compile(pattern), rule, message)
    for pattern, rule, message in (
        (r"\brequire\s*\(", "JS_IMPORT", "require() запрещён"),
        (r"(?m)^\s*import\s", "JS_IMPORT", "Импорт модулей запрещён"),
        (r"\bimport\s*\(", "JS_IMPORT", "Динамический import() запрещён"),
        (r"\bchild_process\b", "JS_MODULE", "Модуль child_process запрещён"),
        (r"\bprocess\b", "JS_MODULE", "Доступ к объекту process запрещён"),
        (r"\b(?:fs|os|vm|net|http|https)\s*\.", "JS_MODULE", "Доступ к системным модулям запрещён"),
        (r"\beval\s*\(", "JS_EVAL", "Вызов eval() запрещён"),
        (r"\bFunction\s*\(", "JS_EVAL", "Конструктор Function() запрещён"),
        (r"\bglobalThis\b", "JS_GLOBAL", "Доступ к globalThis запрещён"),
        (r"\bconstructor\s*\.\s*constructor\b", "JS_ESCAPE", "Обход песочницы запрещён"),
        (r"\b__proto__\b", "JS_ESCAPE", "Обращение к __proto__ запрещено"),
        (r"\b(?:Deno|Bun)\b", "JS_RUNTIME", "Специфичные для других сред API запрещены"),
    )
)


def _is_dunder(name: str) -> bool:
    return len(name) > 4 and name.startswith("__") and name.endswith("__")


def check_python(source: str) -> list[Violation]:
    try:
        tree = ast.parse(source)
    except SyntaxError:
        # Синтаксическую ошибку покажет компилятор/интерпретатор, это не нарушение политики.
        return []

    violations: list[Violation] = []
    for node in ast.walk(tree):
        line = getattr(node, "lineno", None)
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root in PY_FORBIDDEN_MODULES:
                    violations.append(Violation(line, "PY_IMPORT", f"Импорт модуля «{root}» запрещён"))
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or "").split(".")[0]
            if root in PY_FORBIDDEN_MODULES:
                violations.append(Violation(line, "PY_IMPORT", f"Импорт из модуля «{root}» запрещён"))
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in PY_FORBIDDEN_CALLS:
            violations.append(Violation(line, "PY_CALL", f"Вызов «{node.func.id}()» запрещён"))
        elif isinstance(node, ast.Attribute) and _is_dunder(node.attr):
            violations.append(Violation(line, "PY_DUNDER", f"Служебный атрибут «{node.attr}» запрещён"))
        elif isinstance(node, ast.Name) and _is_dunder(node.id) and node.id != "__name__":
            violations.append(Violation(line, "PY_DUNDER", f"Служебное имя «{node.id}» запрещено"))
    return violations


def _regex_violations(source: str, rules: tuple[tuple[re.Pattern[str], str, str], ...]) -> list[Violation]:
    violations: list[Violation] = []
    for pattern, rule, message in rules:
        for match in pattern.finditer(source):
            line = source.count("\n", 0, match.start()) + 1
            violations.append(Violation(line, rule, message))
    return violations


def check_policy(language: CodeLanguage, source: str) -> list[Violation]:
    """Все проверки политики для кода студента. Пустой список — код разрешён."""
    if len(source.encode("utf-8")) > settings.max_code_bytes:
        return [Violation(None, "SIZE", f"Код больше {settings.max_code_bytes // 1024} КБ")]
    if "\x00" in source:
        return [Violation(None, "BINARY", "Бинарные символы в коде запрещены")]

    if language == CodeLanguage.PYTHON:
        violations = check_python(source)
    elif language == CodeLanguage.CPP:
        violations = _regex_violations(source, CPP_RULES)
    else:
        violations = _regex_violations(source, JS_RULES)
    return sorted(violations, key=lambda item: (item.line or 0, item.rule))
