"""Сборка программ для запуска в Piston.

Для ввода-вывода (stdio) программа — это код студента как есть.
Для юнит-тестов (unit) к коду дописывается стенд: он вызывает выражения из тестов
(например, solve(2, 3)) и печатает результат строками с уникальной меткой (nonce).
Метка защищает от подделки результатов: студент не знает её заранее.
"""

import json

from app.models.enums import CodeLanguage
from app.services.execution.base import SourceFile

FILE_NAMES: dict[CodeLanguage, str] = {
    CodeLanguage.PYTHON: "main.py",
    CodeLanguage.CPP: "main.cpp",
    CodeLanguage.JAVASCRIPT: "main.js",
}


def _python_program(source: str, calls: list[str], nonce: str) -> str:
    return (
        source
        + "\n\n# ---- проверочный стенд LMS ----\n"
        + "import json as __lms_json\n"
        + f"__lms_calls = {json.dumps(calls)}\n"
        + "for __lms_index, __lms_expr in enumerate(__lms_calls, 1):\n"
        + "    try:\n"
        + "        __lms_value = eval(__lms_expr)\n"
        + f"        print({json.dumps(nonce)}, __lms_index, 'OK', __lms_json.dumps(__lms_value), flush=True)\n"
        + "    except BaseException as __lms_exc:\n"
        + f"        print({json.dumps(nonce)}, __lms_index, 'ERR', type(__lms_exc).__name__, flush=True)\n"
    )


def _javascript_program(source: str, calls: list[str], nonce: str) -> str:
    return (
        source
        + "\n\n// ---- проверочный стенд LMS ----\n"
        + f"const __lmsCalls = {json.dumps(calls)};\n"
        + "for (let __lmsI = 0; __lmsI < __lmsCalls.length; __lmsI++) {\n"
        + "  try {\n"
        + "    const __lmsValue = eval(__lmsCalls[__lmsI]);\n"
        + f"    console.log({json.dumps(nonce)}, __lmsI + 1, 'OK', JSON.stringify(__lmsValue) ?? 'null');\n"
        + "  } catch (__lmsErr) {\n"
        + f"    console.log({json.dumps(nonce)}, __lmsI + 1, 'ERR', (__lmsErr && __lmsErr.name) || 'Error');\n"
        + "  }\n"
        + "}\n"
    )


def _cpp_program(source: str, calls: list[str], nonce: str) -> str:
    # Код студента может содержать свой main(): переименовываем его макросом,
    # а настоящий main() — стенд — пишется после student-кода.
    lines = [
        "#include <bits/stdc++.h>",
        "#define main __lms_student_main",
        source,
        "#undef main",
        "",
        "int main() {",
    ]
    for index, expr in enumerate(calls, start=1):
        lines.append(f'  try {{ std::cout << "{nonce} " << {index} << " OK " << ({expr}) << "\\n"; }}')
        lines.append(f'  catch (...) {{ std::cout << "{nonce} " << {index} << " ERR Exception" << "\\n"; }}')
    lines += ["  return 0;", "}", ""]
    return "\n".join(lines)


def build_unit_program(
    language: CodeLanguage,
    source: str,
    calls: list[str],
    nonce: str,
) -> list[SourceFile]:
    builders = {
        CodeLanguage.PYTHON: _python_program,
        CodeLanguage.JAVASCRIPT: _javascript_program,
        CodeLanguage.CPP: _cpp_program,
    }
    content = builders[language](source, calls, nonce)
    return [SourceFile(FILE_NAMES[language], content)]
