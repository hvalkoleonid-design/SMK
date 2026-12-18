"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { api, errorMessage } from "@/lib/api";
import { DOC_TYPE_LABELS, LANGUAGE_LABELS, TASK_KIND_LABELS, fromLocalInput, toLocalInput } from "@/lib/labels";
import type { Assignment, CodeLanguage, DocType, TaskKind } from "@/lib/types";
import type { Specialty } from "@/lib/profile";

interface AssignmentEditorProps {
  materialId: number;
  specialty: Specialty;
  assignment: Assignment | null;
  onSaved: (assignment: Assignment) => void;
}

const PROGRAMMING_TASKS: TaskKind[] = ["stdio", "unit", "style"];

/** Создание и редактирование задания: условие, язык или тип документа, лимиты. */
export function AssignmentEditor({ materialId, specialty, assignment, onSaved }: AssignmentEditorProps) {
  const isEconomics = specialty === "38.02.01";
  const [taskKind, setTaskKind] = useState<TaskKind>(assignment?.task_kind ?? (isEconomics ? "document" : "stdio"));
  const [language, setLanguage] = useState<CodeLanguage>(assignment?.language ?? "python");
  const [documentType, setDocumentType] = useState<DocType>(assignment?.document_type ?? "balance");
  const [statement, setStatement] = useState(assignment?.statement ?? "");
  const [starterCode, setStarterCode] = useState(assignment?.starter_code ?? "");
  const [maxScore, setMaxScore] = useState(String(assignment?.max_score ?? 100));
  const [timeLimit, setTimeLimit] = useState(String(assignment?.time_limit_ms ?? 5000));
  const [memoryLimit, setMemoryLimit] = useState(String(assignment?.memory_limit_mb ?? 256));
  const [deadline, setDeadline] = useState(toLocalInput(assignment?.deadline));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Style-проверка доступна только для Python: язык фиксируется.
  const effectiveLanguage: CodeLanguage | null = isEconomics
    ? null
    : taskKind === "style"
      ? "python"
      : language;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    const body = {
      task_kind: taskKind,
      language: effectiveLanguage,
      statement,
      starter_code: starterCode || null,
      document_type: isEconomics ? documentType : null,
      max_score: Number(maxScore),
      time_limit_ms: Number(timeLimit),
      memory_limit_mb: Number(memoryLimit),
      deadline: fromLocalInput(deadline),
    };
    try {
      const result = assignment
        ? await api<Assignment>(`/teacher/assignments/${assignment.id}`, { method: "PATCH", body })
        : await api<Assignment>(`/teacher/materials/${materialId}/assignment`, { method: "POST", body });
      setSaved(true);
      onSaved(result);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const taskOptions: TaskKind[] = isEconomics ? ["document"] : PROGRAMMING_TASKS;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{assignment ? "Задание" : "Создать задание"}</CardTitle>
        <CardDescription>
          {isEconomics
            ? "Студент заполнит документ в конструкторе и отправит его на автопроверку."
            : "Студент пишет код в редакторе; система прогоняет его по тестам задания."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          {saved ? <Alert variant="success">Задание сохранено</Alert> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Тип задания" htmlFor="task-kind">
              <Select id="task-kind" value={taskKind} onChange={(e) => setTaskKind(e.target.value as TaskKind)}>
                {taskOptions.map((kind) => (
                  <option key={kind} value={kind}>
                    {TASK_KIND_LABELS[kind]}
                  </option>
                ))}
              </Select>
            </Field>

            {!isEconomics ? (
              <Field
                label="Язык программирования"
                htmlFor="language"
                hint={taskKind === "style" ? "Проверка PEP8 доступна только для Python" : undefined}
              >
                <Select
                  id="language"
                  value={effectiveLanguage ?? "python"}
                  disabled={taskKind === "style"}
                  onChange={(e) => setLanguage(e.target.value as CodeLanguage)}
                >
                  {(Object.keys(LANGUAGE_LABELS) as CodeLanguage[]).map((lang) => (
                    <option key={lang} value={lang}>
                      {LANGUAGE_LABELS[lang]}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <Field label="Тип документа" htmlFor="document-type">
                <Select id="document-type" value={documentType} onChange={(e) => setDocumentType(e.target.value as DocType)}>
                  {(Object.keys(DOC_TYPE_LABELS) as DocType[]).map((doc) => (
                    <option key={doc} value={doc}>
                      {DOC_TYPE_LABELS[doc]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>

          <Field label="Условие задачи" htmlFor="statement">
            <Textarea id="statement" required value={statement} onChange={(e) => setStatement(e.target.value)} rows={5} />
          </Field>

          {!isEconomics && taskKind !== "style" ? (
            <Field label="Стартовый код (необязательно)" htmlFor="starter" hint="Появится в редакторе студента">
              <Textarea
                id="starter"
                value={starterCode}
                onChange={(e) => setStarterCode(e.target.value)}
                rows={4}
                className="font-mono text-xs"
              />
            </Field>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Максимум баллов" htmlFor="max-score">
              <Input id="max-score" type="number" min={1} max={999} value={maxScore} onChange={(e) => setMaxScore(e.target.value)} />
            </Field>
            <Field label="Лимит времени, мс" htmlFor="time-limit" hint="не более 5000">
              <Input id="time-limit" type="number" min={100} max={5000} value={timeLimit} onChange={(e) => setTimeLimit(e.target.value)} />
            </Field>
            <Field label="Лимит памяти, МБ" htmlFor="memory-limit" hint="не более 256">
              <Input id="memory-limit" type="number" min={16} max={256} value={memoryLimit} onChange={(e) => setMemoryLimit(e.target.value)} />
            </Field>
            <Field label="Срок сдачи" htmlFor="deadline">
              <Input id="deadline" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </Field>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? "Сохранение…" : assignment ? "Сохранить задание" : "Создать задание"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
