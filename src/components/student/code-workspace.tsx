"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckReportView } from "@/components/common/check-report";
import { CodeEditor } from "@/components/code/code-editor";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import {
  GRADE_STATUS_LABELS,
  LANGUAGE_LABELS,
  RUN_STATUS_LABELS,
  VERDICT_LABELS,
  formatDate,
  labelOf,
} from "@/lib/labels";
import type {
  CheckReport,
  CodeLanguage,
  RunResult,
  StudentAssignment,
  StudentSubmissionDetail,
  SubmissionView,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type Busy = "run" | "check" | "submit" | null;

interface CodeWorkspaceProps {
  assignment: StudentAssignment;
  onSubmitted: () => void;
}

function draftKey(assignmentId: number): string {
  return `lms.code.${assignmentId}`;
}

/** Черновик хранится в браузере: студент не потеряет код при перезагрузке страницы. */
function readDraft(assignmentId: number, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return window.localStorage.getItem(draftKey(assignmentId)) ?? fallback;
}

function OutputBlock({ title, text, tone = "default" }: { title: string; text: string; tone?: "default" | "error" }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-slate-600">{title}</p>
      <pre
        className={cn(
          "max-h-64 overflow-auto whitespace-pre-wrap rounded-md p-3 font-mono text-xs",
          tone === "error" ? "bg-red-50 text-red-900" : "bg-slate-950 text-slate-100",
        )}
      >
        {text || "(пусто)"}
      </pre>
    </div>
  );
}

function RunOutput({ result }: { result: RunResult }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant={result.status === "ok" ? "success" : "destructive"}>
          {labelOf(RUN_STATUS_LABELS, result.status)}
        </Badge>
        {result.time_ms !== null ? <span className="text-xs text-slate-500">{result.time_ms} мс</span> : null}
      </div>
      {result.violations.length > 0 ? (
        <Alert variant="warning">
          <p className="font-medium">Код не запущен: нарушена политика безопасности</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {result.violations.map((violation, index) => (
              <li key={index}>
                {violation.line ? `Строка ${violation.line}: ` : ""}
                {violation.message}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {result.compile_output ? <OutputBlock title="Ошибка компиляции" text={result.compile_output} tone="error" /> : null}
      <OutputBlock title="Вывод программы (stdout)" text={result.stdout} />
      {result.stderr ? <OutputBlock title="Ошибки (stderr)" text={result.stderr} tone="error" /> : null}
    </div>
  );
}

function AssignmentSidebar({ assignment }: { assignment: StudentAssignment }) {
  const status = assignment.my_status;
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Условие</CardTitle>
          <CardDescription>
            Максимум баллов: {assignment.max_score}
            {assignment.deadline ? ` · срок: ${formatDate(assignment.deadline)}` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{assignment.statement}</p>
          <p className="text-xs text-slate-500">
            Лимиты: {assignment.time_limit_ms / 1000} с, память {assignment.memory_limit_mb} МБ
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Тесты</CardTitle>
          <CardDescription>Открытые тесты видны всем. Скрытые проверяются при отправке.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {assignment.visible_tests.length === 0 ? (
            <p className="text-sm text-slate-500">Открытых тестов нет.</p>
          ) : null}
          {assignment.visible_tests.map((test) => (
            <div key={test.id} className="rounded-md border border-slate-200 p-3 text-xs">
              <p className="mb-1 font-medium text-slate-700">Тест {test.position}</p>
              {test.call_expr ? (
                <p>
                  Вызов: <code className="font-mono">{test.call_expr}</code>
                </p>
              ) : (
                <p>
                  Вход: <code className="whitespace-pre-wrap font-mono">{test.stdin || "(пусто)"}</code>
                </p>
              )}
              <p>
                Ожидается:{" "}
                <code className="whitespace-pre-wrap font-mono">{test.expected_value ?? test.expected_output}</code>
              </p>
            </div>
          ))}
          {assignment.hidden_tests_count > 0 ? (
            <p className="text-xs text-slate-500">Скрытых тестов: {assignment.hidden_tests_count}</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Мой статус</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={status.status === "graded" ? "success" : status.status === "submitted" ? "warning" : "secondary"}>
              {labelOf(GRADE_STATUS_LABELS, status.status)}
            </Badge>
            <span className="text-slate-600">Попыток: {status.attempts}</span>
          </div>
          {status.last_verdict ? (
            <p className="text-slate-700">Последний результат: {labelOf(VERDICT_LABELS, status.last_verdict)}</p>
          ) : null}
          {status.score !== null ? (
            <p className="font-semibold text-slate-900">
              Оценка: {status.score} из {assignment.max_score}
            </p>
          ) : null}
          {status.feedback ? (
            <div className="rounded-md bg-slate-50 p-3">
              <p className="mb-1 text-xs font-medium text-slate-500">Комментарий преподавателя</p>
              <p className="whitespace-pre-wrap">{status.feedback}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}

/** Редактор кода (Monaco), запуск, проверка по тестам и отправка решения. */
export function CodeWorkspace({ assignment, onSubmitted }: CodeWorkspaceProps) {
  const language: CodeLanguage = assignment.language ?? "python";
  const isStyle = assignment.task_kind === "style";
  const [code, setCode] = useState(() => readDraft(assignment.id, assignment.starter_code ?? ""));
  const [stdin, setStdin] = useState("");
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [report, setReport] = useState<CheckReport | null>(null);
  const [submitted, setSubmitted] = useState<SubmissionView | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    window.localStorage.setItem(draftKey(assignment.id), code);
  }, [assignment.id, code]);

  const canAct = busy === null && code.trim() !== "";

  async function run() {
    setBusy("run");
    setError(null);
    setReport(null);
    setSubmitted(null);
    try {
      setRunResult(await api<RunResult>("/execution/run", { method: "POST", body: { language, source_code: code, stdin } }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function check() {
    setBusy("check");
    setError(null);
    setRunResult(null);
    setSubmitted(null);
    try {
      setReport(
        await api<CheckReport>(`/student/assignments/${assignment.id}/check`, {
          method: "POST",
          body: { language, source_code: code },
        }),
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function submit() {
    if (!window.confirm("Отправить решение преподавателю? Каждая отправка создаёт новую попытку.")) return;
    setBusy("submit");
    setError(null);
    setRunResult(null);
    try {
      const view = await api<SubmissionView>(`/student/assignments/${assignment.id}/submit`, {
        method: "POST",
        body: { language, source_code: code },
      });
      const detail = await api<StudentSubmissionDetail>(`/student/submissions/${view.id}`);
      setSubmitted(view);
      setReport(detail.check_report);
      onSubmitted();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    if (!window.confirm("Вернуть стартовый код? Текущий черновик будет потерян.")) return;
    setCode(assignment.starter_code ?? "");
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-4">
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Badge variant="info">{LANGUAGE_LABELS[language]}</Badge>
              <span className="text-sm text-slate-500">Черновик сохраняется автоматически</span>
            </div>
            <Button variant="outline" size="sm" onClick={reset} disabled={busy !== null}>
              Сбросить код
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <CodeEditor language={language} value={code} onChange={setCode} height={460} />

            {!isStyle ? (
              <div className="space-y-1.5">
                <label htmlFor="stdin" className="text-sm font-medium text-slate-700">
                  Входные данные (stdin) для «Запустить»
                </label>
                <Textarea
                  id="stdin"
                  rows={3}
                  className="font-mono text-xs"
                  value={stdin}
                  onChange={(event) => setStdin(event.target.value)}
                  placeholder="Например: 2 3"
                />
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {!isStyle ? (
                <Button variant="secondary" onClick={() => void run()} disabled={!canAct}>
                  {busy === "run" ? "Запуск…" : "Запустить"}
                </Button>
              ) : null}
              <Button onClick={() => void check()} disabled={!canAct}>
                {busy === "check" ? "Проверка…" : "Проверить"}
              </Button>
              <Button variant="success" onClick={() => void submit()} disabled={!canAct}>
                {busy === "submit" ? "Отправка…" : "Отправить решение"}
              </Button>
            </div>
            <p className="text-xs text-slate-500">
              «Запустить» выполняет код с вашим вводом и ничего не сохраняет. «Проверить» прогоняет тесты без сохранения
              попытки. «Отправить» сохраняет попытку для преподавателя.
            </p>
          </CardContent>
        </Card>

        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {submitted ? (
          <Alert variant="success">
            Решение отправлено (попытка {submitted.attempt_no}).{" "}
            <Link className="underline" href={`/student/submissions/detail?id=${submitted.id}`}>
              Открыть отчёт
            </Link>
          </Alert>
        ) : null}

        {runResult ? (
          <Card>
            <CardHeader>
              <CardTitle>Результат запуска</CardTitle>
            </CardHeader>
            <CardContent>
              <RunOutput result={runResult} />
            </CardContent>
          </Card>
        ) : null}

        {report ? (
          <Card>
            <CardHeader>
              <CardTitle>Результат проверки по тестам</CardTitle>
            </CardHeader>
            <CardContent>
              <CheckReportView report={report} />
            </CardContent>
          </Card>
        ) : null}
      </div>

      <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
        <AssignmentSidebar assignment={assignment} />
      </aside>
    </div>
  );
}
