"use client";

import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, api, errorMessage } from "@/lib/api";
import { buildInitialData, emptyRow, getByPath, setByPath, type DocData } from "@/lib/document-form";
import type { DocIssue, DocTemplate, StudentDocument, SubmissionView, TemplateField, ValidationResult } from "@/lib/types";
import { cn } from "@/lib/utils";

type Setter = (path: string, value: unknown) => void;
type Severity = "error" | "warning";

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : String(value);
}

function issuesAt(issues: DocIssue[], path: string): DocIssue[] {
  return issues.filter((issue) => issue.field === path);
}

function severityOf(list: DocIssue[]): Severity | null {
  if (list.some((issue) => issue.severity === "error")) return "error";
  return list.length > 0 ? "warning" : null;
}

function Messages({ list }: { list: DocIssue[] }) {
  if (list.length === 0) return null;
  return (
    <ul className="space-y-0.5">
      {list.map((issue, index) => (
        <li key={index} className={cn("text-xs", issue.severity === "error" ? "text-red-700" : "text-amber-700")}>
          <span className="font-mono font-semibold">{issue.code}</span> {issue.message}
        </li>
      ))}
    </ul>
  );
}

/** Поле ввода: даты — календарь, суммы и проценты — десятичные, ИНН/КБК — только цифры. */
function ValueInput({
  type,
  value,
  severity,
  label,
  onChange,
}: {
  type: string;
  value: string;
  severity: Severity | null;
  label: string;
  onChange: (value: string) => void;
}) {
  const className = cn(
    "h-9 w-full rounded-md border bg-white px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2",
    severity === "error"
      ? "border-red-400 bg-red-50 focus-visible:ring-red-300"
      : severity === "warning"
        ? "border-amber-400 bg-amber-50 focus-visible:ring-amber-300"
        : "border-slate-300 focus-visible:ring-slate-400",
  );
  const inputMode = type === "money" || type === "number" || type === "percent" ? "decimal" : type === "digits" ? "numeric" : undefined;
  return (
    <input
      type={type === "date" ? "date" : "text"}
      inputMode={inputMode}
      aria-label={label}
      placeholder={inputMode === "decimal" ? "0.00" : undefined}
      value={value}
      className={className}
      onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
    />
  );
}

function FieldBlock({
  field,
  data,
  issues,
  setValue,
}: {
  field: TemplateField;
  data: DocData;
  issues: DocIssue[];
  setValue: Setter;
}) {
  const list = issuesAt(issues, field.key);
  return (
    <div data-field={field.key} className="space-y-1.5">
      <label className="text-sm font-medium text-slate-700">
        {field.label}
        {field.required ? <span className="text-red-600"> *</span> : null}
      </label>
      <ValueInput
        type={field.type}
        value={asText(getByPath(data, field.key))}
        severity={severityOf(list)}
        label={field.label}
        onChange={(value) => setValue(field.key, value)}
      />
      {field.hint && list.length === 0 ? <p className="text-xs text-slate-500">{field.hint}</p> : null}
      <Messages list={list} />
    </div>
  );
}

function TableBlock({
  field,
  data,
  issues,
  setValue,
}: {
  field: TemplateField;
  data: DocData;
  issues: DocIssue[];
  setValue: Setter;
}) {
  const rows = (getByPath(data, field.key) as DocData[] | undefined) ?? [];
  const tableIssues = issuesAt(issues, field.key);

  return (
    <div data-field={field.key} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-700">
            {field.label}
            {field.required ? <span className="text-red-600"> *</span> : null}
          </p>
          {field.hint ? <p className="text-xs text-slate-500">{field.hint}</p> : null}
        </div>
        <Button size="sm" variant="outline" onClick={() => setValue(field.key, [...rows, emptyRow(field)])}>
          + Строка
        </Button>
      </div>

      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-600">
            <tr>
              <th className="w-10 px-2 py-2 font-medium">№</th>
              {field.columns.map((column) => (
                <th key={column.key} className="px-2 py-2 font-medium">
                  {column.label}
                </th>
              ))}
              <th className="w-10 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-slate-100 align-top">
                <td className="px-2 py-2 text-slate-500">{index + 1}</td>
                {field.columns.map((column) => {
                  const path = `${field.key}[${index}].${column.key}`;
                  const cellIssues = issuesAt(issues, path);
                  return (
                    <td key={column.key} data-field={path} className="min-w-32 px-2 py-2">
                      <ValueInput
                        type={column.type}
                        value={asText(row[column.key])}
                        severity={severityOf(cellIssues)}
                        label={`${column.label}, строка ${index + 1}`}
                        onChange={(value) => setValue(path, value)}
                      />
                      <div className="mt-1">
                        <Messages list={cellIssues} />
                      </div>
                    </td>
                  );
                })}
                <td className="px-2 py-2 text-center">
                  <button
                    type="button"
                    aria-label={`Удалить строку ${index + 1}`}
                    className="text-slate-400 hover:text-red-600"
                    onClick={() => setValue(field.key, rows.filter((_, position) => position !== index))}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 ? <p className="text-xs text-slate-500">Строк нет. Добавьте хотя бы одну.</p> : null}
      <Messages list={tableIssues} />
    </div>
  );
}

function ResultPanel({
  issues,
  checked,
  onFocus,
}: {
  issues: DocIssue[];
  checked: boolean;
  onFocus: (path: string) => void;
}) {
  if (!checked) {
    return (
      <p className="text-sm text-slate-500">
        Заполните документ и нажмите «Проверить». Ошибки подсветятся в полях формы.
      </p>
    );
  }
  if (issues.length === 0) {
    return <Alert variant="success">Ошибок не найдено. Документ соответствует правилам.</Alert>;
  }
  const errorCount = issues.filter((issue) => issue.severity === "error").length;
  const warningCount = issues.length - errorCount;

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">
        <span className="font-semibold text-red-700">Ошибок: {errorCount}</span>
        {" · "}
        <span className="font-semibold text-amber-700">Предупреждений: {warningCount}</span>
      </p>
      <ul className="space-y-2">
        {issues.map((issue, index) => (
          <li key={`${issue.field}-${issue.code}-${index}`}>
            <button
              type="button"
              onClick={() => onFocus(issue.field)}
              className={cn(
                "w-full rounded-md border bg-white p-2.5 text-left text-sm transition hover:bg-slate-50",
                issue.severity === "error" ? "border-red-200" : "border-amber-200",
              )}
            >
              <span className="flex flex-wrap items-center gap-2">
                <Badge variant={issue.severity === "error" ? "destructive" : "warning"}>{issue.code}</Badge>
                <code className="truncate font-mono text-xs text-slate-500">{issue.field}</code>
              </span>
              <span className="mt-1 block text-slate-800">{issue.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Конструктор документа 38.02.01: форма по шаблону, проверка с подсветкой полей и отправка. */
export function DocumentEditor({ doc, template }: { doc: StudentDocument; template: DocTemplate }) {
  const router = useRouter();
  const [title, setTitle] = useState(doc.title);
  const [data, setData] = useState<DocData>(() => ({ ...buildInitialData(template), ...doc.data }));
  const [issues, setIssues] = useState<DocIssue[]>(() => doc.last_check?.issues ?? []);
  const [checked, setChecked] = useState(doc.last_check !== null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"save" | "check" | "submit" | "delete" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<"success" | "warning" | "destructive">("success");
  const [error, setError] = useState<string | null>(null);

  const setValue: Setter = (path, value) => {
    setData((previous) => setByPath(previous, path, value));
    setDirty(true);
  };

  async function saveDraft(): Promise<void> {
    await api<StudentDocument>(`/student/documents/${doc.id}`, { method: "PUT", body: { title, data } });
    setDirty(false);
  }

  async function runSave() {
    setBusy("save");
    setError(null);
    setNotice(null);
    try {
      await saveDraft();
      setNoticeTone("success");
      setNotice("Черновик сохранён");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function runCheck() {
    setBusy("check");
    setError(null);
    setNotice(null);
    try {
      await saveDraft();
      const result = await api<ValidationResult>(`/student/documents/${doc.id}/check`, { method: "POST" });
      setIssues(result.issues);
      setChecked(true);
      if (result.valid) {
        setNoticeTone(result.warnings_count > 0 ? "warning" : "success");
        setNotice(result.warnings_count > 0 ? `Ошибок нет, предупреждений: ${result.warnings_count}` : "Ошибок не найдено");
      } else {
        setNoticeTone("destructive");
        setNotice(`Найдено ошибок: ${result.errors_count}. Исправьте поля, подсвеченные красным`);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function runSubmit() {
    if (!window.confirm("Отправить документ преподавателю?")) return;
    setBusy("submit");
    setError(null);
    setNotice(null);
    try {
      await saveDraft();
      const view = await api<SubmissionView>(`/student/documents/${doc.id}/submit`, { method: "POST", body: {} });
      router.push(`/student/submissions/detail?id=${view.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "DOCUMENT_INVALID" && Array.isArray(err.details)) {
        setIssues(err.details as DocIssue[]);
        setChecked(true);
      }
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  async function runDelete() {
    if (!window.confirm("Удалить черновик? Это действие нельзя отменить.")) return;
    setBusy("delete");
    try {
      await api(`/student/documents/${doc.id}`, { method: "DELETE" });
      router.push("/student/documents");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  function focusField(path: string) {
    const container = window.document.querySelector<HTMLElement>(`[data-field="${CSS.escape(path)}"]`);
    if (!container) return;
    container.scrollIntoView({ behavior: "smooth", block: "center" });
    container.querySelector<HTMLInputElement>("input")?.focus();
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Реквизиты документа</CardTitle>
            <CardDescription>{template.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            <label htmlFor="doc-title" className="text-sm font-medium text-slate-700">
              Название черновика
            </label>
            <Input id="doc-title" value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} />
          </CardContent>
        </Card>

        {template.sections.map((section) => (
          <Card key={section.title}>
            <CardHeader>
              <CardTitle>{section.title}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              {section.fields.map((field) =>
                field.type === "table" ? (
                  <div key={field.key} className="md:col-span-2">
                    <TableBlock field={field} data={data} issues={issues} setValue={setValue} />
                  </div>
                ) : (
                  <FieldBlock key={field.key} field={field} data={data} issues={issues} setValue={setValue} />
                ),
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
        <Card>
          <CardHeader>
            <CardTitle>Действия</CardTitle>
            {doc.assignment_id ? null : (
              <CardDescription>Черновик не привязан к заданию, поэтому отправка недоступна.</CardDescription>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            <Button className="w-full" variant="outline" onClick={() => void runSave()} disabled={busy !== null}>
              {busy === "save" ? "Сохранение…" : "Сохранить черновик"}
            </Button>
            <Button className="w-full" onClick={() => void runCheck()} disabled={busy !== null}>
              {busy === "check" ? "Проверка…" : "Проверить"}
            </Button>
            <Button
              className="w-full"
              variant="success"
              onClick={() => void runSubmit()}
              disabled={busy !== null || !doc.assignment_id}
            >
              {busy === "submit" ? "Отправка…" : "Отправить преподавателю"}
            </Button>
            <Button className="w-full" variant="ghost" onClick={() => void runDelete()} disabled={busy !== null}>
              Удалить черновик
            </Button>
            {dirty ? <Alert variant="warning">Данные изменены. Проверьте документ ещё раз.</Alert> : null}
            {notice ? <Alert variant={noticeTone}>{notice}</Alert> : null}
            {error ? <Alert variant="destructive">{error}</Alert> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Результат проверки</CardTitle>
          </CardHeader>
          <CardContent>
            <ResultPanel issues={issues} checked={checked} onFocus={focusField} />
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
