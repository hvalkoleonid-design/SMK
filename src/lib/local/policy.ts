/**
 * Статическая политика для кода студентов (повтор backend/app/security/static_check.py).
 *
 * В автономной версии Python проверяется регулярными выражениями, а не разбором AST:
 * это приближение, поэтому главный барьер — изоляция песочницы (отдельный поток браузера,
 * остановка по лимиту времени). Политика нужна для понятной обратной связи студенту.
 */

export interface Violation {
  line: number | null;
  rule: string;
  message: string;
}

const MAX_CODE_BYTES = 64 * 1024;

const PY_FORBIDDEN_MODULES = new Set([
  "os", "sys", "subprocess", "socket", "shutil", "ctypes", "importlib", "multiprocessing",
  "pathlib", "builtins", "signal", "resource", "threading", "asyncio", "http", "urllib",
  "requests", "pickle", "marshal", "shelve", "glob", "tempfile", "pty", "fcntl", "select",
  "ssl", "inspect", "gc", "code", "codeop", "runpy", "io", "js", "pyodide",
]);

const CPP_RULES: [RegExp, string, string][] = [
  [/\bsystem\s*\(/, "CPP_CALL", "Вызов system() запрещён"],
  [/\bpopen\s*\(/, "CPP_CALL", "Вызов popen() запрещён"],
  [/\bfork\s*\(/, "CPP_CALL", "Вызов fork() запрещён"],
  [/\bexec(?:l|le|lp|lpe|v|ve|vp|vpe)?\s*\(/, "CPP_CALL", "Семейство exec*() запрещено"],
  [/\bdlopen\s*\(/, "CPP_CALL", "Вызов dlopen() запрещён"],
  [/\bsocket\s*\(/, "CPP_CALL", "Создание сокетов запрещено"],
  [
    /#\s*include\s*[<"](?:unistd\.h|dlfcn\.h|spawn\.h|sys\/[^>"]*|netinet\/[^>"]*|arpa\/[^>"]*|fstream|filesystem|thread|process\.h)[>"]/,
    "CPP_INCLUDE",
    "Подключение системного заголовка запрещено",
  ],
  [/\b(?:ifstream|ofstream|fstream)\b/, "CPP_FILE", "Работа с файлами запрещена"],
  [/\b__asm__\b|\basm\s*\(/, "CPP_ASM", "Ассемблерные вставки запрещены"],
];

const JS_RULES: [RegExp, string, string][] = [
  [/\brequire\s*\(/, "JS_IMPORT", "require() запрещён"],
  [/^\s*import\s/m, "JS_IMPORT", "Импорт модулей запрещён"],
  [/\bimport\s*\(/, "JS_IMPORT", "Динамический import() запрещён"],
  [/\bchild_process\b/, "JS_MODULE", "Модуль child_process запрещён"],
  [/\bprocess\b/, "JS_MODULE", "Доступ к объекту process запрещён"],
  [/\b(?:fs|os|vm|net|http|https)\s*\./, "JS_MODULE", "Доступ к системным модулям запрещён"],
  [/\beval\s*\(/, "JS_EVAL", "Вызов eval() запрещён"],
  [/\bFunction\s*\(/, "JS_EVAL", "Конструктор Function() запрещён"],
  [/\bglobalThis\b/, "JS_GLOBAL", "Доступ к globalThis запрещён"],
  [/\bconstructor\s*\.\s*constructor\b/, "JS_ESCAPE", "Обход песочницы запрещён"],
  [/\b__proto__\b/, "JS_ESCAPE", "Обращение к __proto__ запрещено"],
  [/\b(?:fetch|XMLHttpRequest|WebSocket|importScripts)\b/, "JS_NETWORK", "Сетевые функции браузера запрещены"],
  [/\bself\b|\bpostMessage\b/, "JS_GLOBAL", "Доступ к служебным объектам потока запрещён"],
];

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

function regexViolations(source: string, rules: [RegExp, string, string][]): Violation[] {
  const found: Violation[] = [];
  for (const [pattern, rule, message] of rules) {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    for (const match of source.matchAll(new RegExp(pattern.source, flags))) {
      found.push({ line: lineOf(source, match.index ?? 0), rule, message });
    }
  }
  return found;
}

function pythonViolations(source: string): Violation[] {
  const found: Violation[] = [];

  for (const match of source.matchAll(/^[ \t]*import\s+([^\n#]+)/gm)) {
    for (const part of match[1].split(",")) {
      const root = part.trim().split(/\s+as\s+/)[0].split(".")[0].trim();
      if (PY_FORBIDDEN_MODULES.has(root)) {
        found.push({ line: lineOf(source, match.index ?? 0), rule: "PY_IMPORT", message: `Импорт модуля «${root}» запрещён` });
      }
    }
  }

  for (const match of source.matchAll(/^[ \t]*from\s+([\w.]+)\s+import\b/gm)) {
    const root = match[1].split(".")[0];
    if (PY_FORBIDDEN_MODULES.has(root)) {
      found.push({ line: lineOf(source, match.index ?? 0), rule: "PY_IMPORT", message: `Импорт из модуля «${root}» запрещён` });
    }
  }

  for (const match of source.matchAll(
    /(?<![\w.])(eval|exec|compile|__import__|open|breakpoint|globals|locals|vars|getattr|setattr|delattr)\s*\(/g,
  )) {
    found.push({ line: lineOf(source, match.index ?? 0), rule: "PY_CALL", message: `Вызов «${match[1]}()» запрещён` });
  }

  for (const match of source.matchAll(/\.__(?!name__|main__)\w+__/g)) {
    found.push({
      line: lineOf(source, match.index ?? 0),
      rule: "PY_DUNDER",
      message: `Служебный атрибут «${match[0].slice(1)}» запрещён`,
    });
  }

  for (const match of source.matchAll(/(?<![\w.])(?<!def\s)(?<!from\s)__(?!name__|main__)\w+__(?!\w)/g)) {
    found.push({ line: lineOf(source, match.index ?? 0), rule: "PY_DUNDER", message: `Служебное имя «${match[0]}» запрещено` });
  }

  return found;
}

/** Все проверки политики для кода студента. Пустой список — код разрешён. */
export function checkPolicy(language: string, source: string): Violation[] {
  if (new TextEncoder().encode(source).length > MAX_CODE_BYTES) {
    return [{ line: null, rule: "SIZE", message: `Код больше ${MAX_CODE_BYTES / 1024} КБ` }];
  }
  if (source.includes("\u0000")) return [{ line: null, rule: "BINARY", message: "Бинарные символы в коде запрещены" }];

  const violations =
    language === "python"
      ? pythonViolations(source)
      : language === "cpp"
        ? regexViolations(source, CPP_RULES)
        : regexViolations(source, JS_RULES);

  return violations.sort((a, b) => (a.line ?? 0) - (b.line ?? 0) || a.rule.localeCompare(b.rule));
}
