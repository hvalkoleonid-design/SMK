"use client";

import { useState } from "react";
import { CheckReportView } from "@/components/common/check-report";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, Textarea } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { LANGUAGE_LABELS } from "@/lib/labels";
import type { Assignment, CheckReport, CodeLanguage } from "@/lib/types";

/** Проверка эталонного решения преподавателем: видны все тесты, включая скрытые. Ничего не сохраняется. */
export function DryRunPanel({ assignment }: { assignment: Assignment }) {
  const [language, setLanguage] = useState<CodeLanguage>(assignment.language ?? "python");
  const [code, setCode] = useState("");
  const [report, setReport] = useState<CheckReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (assignment.task_kind === "document") return null;

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const result = await api<CheckReport>(`/teacher/assignments/${assignment.id}/dry-run`, {
        method: "POST",
        body: { language, source_code: code },
      });
      setReport(result);
    } catch (err) {
      setError(errorMessage(err));
      setReport(null);
    } finally {
      setBusy(false);
    }
  }

  const languageLocked = assignment.task_kind === "style" || assignment.language !== null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Проверка эталонного решения</CardTitle>
        <CardDescription>
          Прогон решения по тестам задания, как у студента, но со всеми тестами. Ничего не сохраняется.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
          <Select value={language} disabled={languageLocked} onChange={(e) => setLanguage(e.target.value as CodeLanguage)}>
            {(Object.keys(LANGUAGE_LABELS) as CodeLanguage[]).map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABELS[lang]}
              </option>
            ))}
          </Select>
          <Textarea
            rows={8}
            className="font-mono text-xs"
            placeholder="Вставьте эталонное решение"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <div className="flex justify-end">
          <Button onClick={() => void run()} disabled={busy || code.trim() === ""}>
            {busy ? "Проверка…" : "Проверить эталон"}
          </Button>
        </div>
        {report ? <CheckReportView report={report} /> : null}
      </CardContent>
    </Card>
  );
}
