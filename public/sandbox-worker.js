/*
 * Песочница автономной версии (Web Worker). Код студента выполняется в отдельном потоке браузера:
 * зависший код не блокирует страницу, а по лимиту времени поток останавливается целиком.
 * Python — CPython в WebAssembly (Pyodide, загружается с CDN при первом запуске).
 * JavaScript — функция в этом потоке: у неё нет доступа к DOM, localStorage и файлам.
 */

var PYODIDE_VERSION = "0.26.4";
var PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v" + PYODIDE_VERSION + "/full/";

var pyodidePromise = null;
var stylePackagesReady = false;
var pyOut = [];
var pyErr = [];

// Проверка стиля PEP8 (pycodestyle) и типичных ошибок (pyflakes). Тот же смысл, что у flake8 в backend.
var STYLE_CHECK = `
import json
import pycodestyle
import pyflakes.api

_FLAKE_CODES = {
    "UnusedImport": "F401",
    "UndefinedName": "F821",
    "UnusedVariable": "F841",
    "RedefinedWhileUnused": "F811",
    "ImportStarUsed": "F403",
    "UndefinedLocal": "F823",
}


class _FlakesReport:
    def __init__(self, items):
        self.items = items

    def flake(self, message):
        code = _FLAKE_CODES.get(type(message).__name__, "F999")
        self.items.append({"line": message.lineno, "col": message.col + 1, "code": code,
                           "message": message.message % message.message_args})

    def unexpectedError(self, filename, msg):
        self.items.append({"line": 1, "col": 1, "code": "F999", "message": str(msg)})

    def syntaxError(self, filename, msg, lineno, offset, text):
        self.items.append({"line": lineno or 1, "col": (offset or 0) + 1, "code": "E999", "message": msg})


class _StyleReport(pycodestyle.BaseReport):
    def __init__(self, options, items):
        super().__init__(options)
        self.items = items

    def error(self, line_number, offset, text, check):
        self.items.append({"line": line_number, "col": offset + 1, "code": text[:4], "message": text[5:]})


def lms_style_check(source):
    items = []
    pyflakes.api.check(source, "main.py", reporter=_FlakesReport(items))
    options = pycodestyle.StyleGuide(max_line_length=79).options
    checker = pycodestyle.Checker(filename="main.py", lines=source.splitlines(True),
                                  options=options, report=_StyleReport(options, items))
    checker.check_all()
    items.sort(key=lambda item: (item["line"], item["col"]))
    return json.dumps(items, ensure_ascii=False)
`;

function joinLines(lines) {
  return lines.map(function (line) { return line + "\n"; }).join("");
}

function loadPython() {
  if (!pyodidePromise) {
    importScripts(PYODIDE_URL + "pyodide.js");
    pyodidePromise = self.loadPyodide({
      indexURL: PYODIDE_URL,
      stdout: function (line) { pyOut.push(line); },
      stderr: function (line) { pyErr.push(line); },
    }).catch(function (error) {
      // Не сохраняем неудачную загрузку: следующая попытка начнётся заново.
      pyodidePromise = null;
      throw error;
    });
  }
  return pyodidePromise;
}

async function ensureStylePackages(py) {
  if (stylePackagesReady) return;
  await py.loadPackage("micropip");
  await py.runPythonAsync("import micropip\nawait micropip.install(['pycodestyle', 'pyflakes'])");
  stylePackagesReady = true;
}

async function runPython(py, source, stdin) {
  pyOut = [];
  pyErr = [];
  py.globals.set("__lms_stdin", stdin);
  // Ввод студента — через sys.stdin, поэтому input() и sys.stdin.read() работают как на сервере.
  await py.runPythonAsync("import sys, io\nsys.stdin = io.StringIO(__lms_stdin)");
  var namespace = py.runPython("{}"); // свежее пространство имён: переменные прошлого запуска не видны
  var failed = false;
  var message = "";
  try {
    await py.runPythonAsync(source, { globals: namespace });
  } catch (error) {
    failed = true;
    message = String(error && error.message ? error.message : error);
  }
  return {
    stdout: joinLines(pyOut),
    stderr: failed ? message : joinLines(pyErr),
    status: failed ? "RE" : null,
    code: failed ? 1 : 0,
  };
}

async function runStyle(py, source) {
  py.globals.set("__lms_source", source);
  var json = await py.runPythonAsync(STYLE_CHECK + "\nlms_style_check(__lms_source)");
  return { stdout: "", stderr: "", status: null, code: 0, style: JSON.parse(json) };
}

function runJavaScript(source, stdin) {
  var logs = [];
  var errors = [];
  var lines = stdin.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  var input = function () { return lines.length ? lines.shift() : ""; };

  var format = function (args) {
    return Array.prototype.map.call(args, function (value) {
      if (typeof value === "string") return value;
      try {
        var text = JSON.stringify(value);
        return text === undefined ? String(value) : text;
      } catch (error) {
        return String(value);
      }
    }).join(" ");
  };
  var fakeConsole = {
    log: function () { logs.push(format(arguments)); },
    info: function () { logs.push(format(arguments)); },
    warn: function () { logs.push(format(arguments)); },
    error: function () { errors.push(format(arguments)); },
  };

  try {
    var fn = new Function("console", "input", source);
    fn(fakeConsole, input);
    return { stdout: joinLines(logs), stderr: joinLines(errors), status: null, code: 0 };
  } catch (error) {
    return {
      stdout: joinLines(logs),
      stderr: String(error && error.stack ? error.stack : error),
      status: "RE",
      code: 1,
    };
  }
}

self.onmessage = async function (event) {
  var message = event.data;
  var id = message.id;
  try {
    var py = null;
    if (message.language === "python") {
      // Загрузку интерпретатора делаем до сигнала «started»: лимит времени на неё не распространяется.
      py = await loadPython();
      if (message.style) await ensureStylePackages(py);
    }

    self.postMessage({ type: "started", id: id });
    var startedAt = Date.now();

    var result;
    if (message.language === "python") {
      result = message.style
        ? await runStyle(py, message.source)
        : await runPython(py, message.source, message.stdin || "");
    } else {
      result = runJavaScript(message.source, message.stdin || "");
    }

    self.postMessage({
      type: "result",
      id: id,
      stdout: result.stdout,
      stderr: result.stderr,
      status: result.status || null,
      code: result.code,
      wallTimeMs: Date.now() - startedAt,
      style: result.style || [],
    });
  } catch (error) {
    self.postMessage({
      type: "error",
      id: id,
      message: String(error && error.message ? error.message : error),
    });
  }
};
