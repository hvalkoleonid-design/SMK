"use client";

import Link from "next/link";
import { Suspense, useRef, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState, ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { requireId, useNumericParam } from "@/lib/route-params";
import { useApi } from "@/lib/use-api";
import type { Group, ImportResult, Student } from "@/lib/types";
import { cn } from "@/lib/utils";

function AddStudentForm({ group, onAdded }: { group: Group; onAdded: () => void }) {
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api<Student>("/teacher/students", {
        method: "POST",
        body: { full_name: fullName, specialty_code: group.specialty_code, group_id: group.id },
      });
      setFullName("");
      onAdded();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      {error ? <Alert variant="destructive" className="w-full">{error}</Alert> : null}
      <Field label="ФИО студента" htmlFor="student-name" className="flex-1">
        <Input
          id="student-name"
          required
          minLength={2}
          placeholder="Иванов Иван Иванович"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
      </Field>
      <Button type="submit" disabled={busy || fullName.trim().length < 2}>
        {busy ? "Добавление…" : "Добавить"}
      </Button>
    </form>
  );
}

function ImportCsvForm({ onImported }: { onImported: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api<ImportResult>("/teacher/students/import", { method: "POST", form }));
      onImported();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={upload} className="space-y-3">
      <p className="text-sm text-slate-600">
        Файл CSV с колонками <code className="rounded bg-slate-100 px-1">ФИО;Специальность;Группа</code>. Специальность — код
        (09.02.07), группа — точное название. Строки с ошибками пропускаются и перечисляются ниже.
      </p>
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {result ? (
        <Alert variant={result.errors.length ? "warning" : "success"}>
          <p>Добавлено студентов: {result.created}</p>
          {result.errors.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {result.errors.map((item) => (
                <li key={`${item.line}-${item.message}`}>
                  Строка {item.line}: {item.message}
                </li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <input ref={fileInput} type="file" accept=".csv,text/csv" required className="text-sm" />
        <Button type="submit" variant="outline" disabled={busy}>
          {busy ? "Импорт…" : "Импортировать"}
        </Button>
      </div>
    </form>
  );
}

function GroupDetail() {
  const groupId = useNumericParam("id");
  const group = useApi(async () => {
    const all = await api<Group[]>("/teacher/groups");
    const found = all.find((item) => item.id === requireId(groupId));
    if (!found) throw new Error("Группа не найдена");
    return found;
  }, [groupId]);
  const students = useApi(async () => api<Student[]>(`/teacher/groups/${requireId(groupId)}/students`), [groupId]);
  const allGroups = useApi(() => api<Group[]>("/teacher/groups"), [groupId]);
  const [error, setError] = useState<string | null>(null);

  function reloadAll() {
    group.reload();
    students.reload();
    allGroups.reload();
  }

  async function moveStudent(student: Student, targetGroupId: number) {
    setError(null);
    try {
      await api(`/teacher/students/${student.id}`, { method: "PATCH", body: { group_id: targetGroupId } });
      reloadAll();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function removeStudent(student: Student) {
    if (!window.confirm(`Удалить студента «${student.full_name}»?`)) return;
    setError(null);
    try {
      await api(`/teacher/students/${student.id}`, { method: "DELETE" });
      reloadAll();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const sameSpecialtyGroups = allGroups.data?.filter((item) => item.specialty_code === group.data?.specialty_code) ?? [];

  return (
    <>
      <PageHeader
        title={group.data ? `Группа ${group.data.name}` : "Группа"}
        description={group.data ? `Специальность ${group.data.specialty_code}, курс ${group.data.course}` : undefined}
        actions={
          <Link href={`/teacher/journal/detail?groupId=${groupId}`} className={cn(buttonVariants({ variant: "outline" }))}>
            Журнал группы
          </Link>
        }
      />
      <ErrorAlert error={group.error} onRetry={group.reload} />
      {error ? <ErrorAlert error={error} /> : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Студенты</CardTitle>
            <CardDescription>Переведите студента в другую группу той же специальности или удалите его.</CardDescription>
          </CardHeader>
          <CardContent>
            <ErrorAlert error={students.error} onRetry={students.reload} />
            {students.loading ? <LoadingBlock /> : null}
            {students.data && students.data.length === 0 ? <EmptyState text="В группе пока нет студентов." /> : null}
            {students.data && students.data.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ФИО</TableHead>
                    <TableHead>Перевести в группу</TableHead>
                    <TableHead className="text-right">Действия</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {students.data.map((student) => (
                    <TableRow key={student.id}>
                      <TableCell className="font-medium">{student.full_name}</TableCell>
                      <TableCell>
                        <Select
                          aria-label={`Группа студента ${student.full_name}`}
                          className="h-8 text-xs"
                          value={student.group_id ?? ""}
                          onChange={(e) => void moveStudent(student, Number(e.target.value))}
                        >
                          {sameSpecialtyGroups.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </Select>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => void removeStudent(student)}>
                          Удалить
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-6">
          {group.data ? (
            <Card>
              <CardHeader>
                <CardTitle>Добавить студента</CardTitle>
                <CardDescription>Специальность и группа подставятся автоматически.</CardDescription>
              </CardHeader>
              <CardContent>
                <AddStudentForm group={group.data} onAdded={reloadAll} />
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Импорт списка</CardTitle>
            </CardHeader>
            <CardContent>
              <ImportCsvForm onImported={reloadAll} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

export default function GroupDetailPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <GroupDetail />
    </Suspense>
  );
}
