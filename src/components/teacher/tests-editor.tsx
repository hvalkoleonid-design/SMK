"use client";

import { useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import type { Assignment, TaskKind, TestCase } from "@/lib/types";

interface TestsEditorProps {
  assignment: Assignment;
  onSaved: (assignment: Assignment) => void;
}

interface DraftTest {
  key: string;
  is_hidden: boolean;
  weight: string;
  stdin: string;
  expected_output: string;
  call_expr: string;
  expected_value: string;
}

let draftCounter = 0;
function nextKey(): string {
  draftCounter += 1;
  return `draft-${draftCounter}`;
}

function toDraft(test: TestCase): DraftTest {
  return {
    key: `test-${test.id}`,
    is_hidden: test.is_hidden,
    weight: String(test.weight),
    stdin: test.stdin ?? "",
    expected_output: test.expected_output ?? "",
    call_expr: test.call_expr ?? "",
    expected_value: test.expected_value ?? "",
  };
}

function emptyDraft(): DraftTest {
  return { key: nextKey(), is_hidden: false, weight: "1", stdin: "", expected_output: "", call_expr: "", expected_value: "" };
}

/** Редактирование тестов: для stdio — вход и ожидаемый вывод, для unit — вызов и ожидаемое JSON-значение. */
export function TestsEditor({ assignment, onSaved }: TestsEditorProps) {
  const [rows, setRows] = useState<DraftTest[]>(() => assignment.tests.map(toDraft));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const kind: TaskKind = assignment.task_kind;
  const usesTests = kind === "stdio" || kind === "unit";

  function update(key: string, patch: Partial<DraftTest>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function removeRow(key: string) {
    setRows((current) => current.filter((row) => row.key !== key));
  }

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    const tests = rows.map((row) => ({
      is_hidden: row.is_hidden,
      weight: Number(row.weight) || 1,
      stdin: kind === "stdio" ? row.stdin : null,
      expected_output: kind === "stdio" ? row.expected_output : null,
      call_expr: kind === "unit" ? row.call_expr : null,
      expected_value: kind === "unit" ? row.expected_value : null,
    }));
    try {
      const result = await api<Assignment>(`/teacher/assignments/${assignment.id}/tests`, {
        method: "PUT",
        body: { tests },
      });
      setRows(result.tests.map(toDraft));
      setSaved(true);
      onSaved(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function importFile(file: File) {
    setBusy(true);
    setError(null);
    setSaved(false);
    const form = new FormData();
    form.append("file", file);
    try {
      const result = await api<Assignment>(`/teacher/assignments/${assignment.id}/tests/import`, {
        method: "POST",
        form,
      });
      setRows(result.tests.map(toDraft));
      setSaved(true);
      onSaved(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  if (!usesTests) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Тесты</CardTitle>
          <CardDescription>
            Для типа «{kind === "style" ? "проверка PEP8" : "конструктор документов"}» тесты не используются.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>Тесты задания</CardTitle>
          <CardDescription>
            {kind === "stdio"
              ? "Студент получит программу на вход и сравнит её вывод с ожидаемым. Скрытые тесты не показываются."
              : "Выражение вызывается в программе студента; результат сравнивается с ожидаемым JSON-значением."}
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importFile(file);
            }}
          />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => fileInput.current?.click()}>
            Загрузить JSON
          </Button>
          <Button variant="outline" size="sm" onClick={() => setRows((current) => [...current, emptyDraft()])}>
            Добавить тест
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {saved ? <Alert variant="success">Тесты сохранены</Alert> : null}
        {rows.length === 0 ? (
          <Alert variant="warning">Тестов нет. Без тестов задание нельзя проверить автоматически.</Alert>
        ) : null}

        {rows.map((row, index) => (
          <div key={row.key} className="rounded-lg border border-slate-200 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">Тест {index + 1}</span>
                {row.is_hidden ? <Badge variant="outline">скрытый</Badge> : null}
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={row.is_hidden} onChange={(e) => update(row.key, { is_hidden: e.target.checked })} />
                  Скрытый
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  Вес
                  <Input
                    type="number"
                    min={0.1}
                    step={0.1}
                    className="h-8 w-20"
                    value={row.weight}
                    onChange={(e) => update(row.key, { weight: e.target.value })}
                  />
                </label>
                <Button variant="ghost" size="sm" onClick={() => removeRow(row.key)}>
                  Удалить
                </Button>
              </div>
            </div>

            {kind === "stdio" ? (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Входные данные (stdin)</label>
                  <Textarea
                    rows={3}
                    className="font-mono text-xs"
                    value={row.stdin}
                    onChange={(e) => update(row.key, { stdin: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Ожидаемый вывод</label>
                  <Textarea
                    rows={3}
                    className="font-mono text-xs"
                    value={row.expected_output}
                    onChange={(e) => update(row.key, { expected_output: e.target.value })}
                  />
                </div>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Вызов</label>
                  <Input
                    className="font-mono text-xs"
                    placeholder="solve(2, 3)"
                    value={row.call_expr}
                    onChange={(e) => update(row.key, { call_expr: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-slate-700">Ожидаемое значение (JSON)</label>
                  <Input
                    className="font-mono text-xs"
                    placeholder="5"
                    value={row.expected_value}
                    onChange={(e) => update(row.key, { expected_value: e.target.value })}
                  />
                </div>
              </div>
            )}
          </div>
        ))}

        <div className="flex justify-end">
          <Button onClick={() => void save()} disabled={busy}>
            {busy ? "Сохранение…" : "Сохранить тесты"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
