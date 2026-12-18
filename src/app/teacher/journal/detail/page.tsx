"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { AttendancePanel } from "@/components/teacher/attendance-panel";
import { PageHeader } from "@/components/common/page-header";
import { ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, downloadFile, errorMessage } from "@/lib/api";
import { formatDate, TASK_KIND_LABELS, labelOf } from "@/lib/labels";
import { requireId, useNumericParam } from "@/lib/route-params";
import { useApi } from "@/lib/use-api";
import type { JournalData, Lesson } from "@/lib/types";
import { cn } from "@/lib/utils";

function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function LessonForm({ groupId, onCreated }: { groupId: number; onCreated: (lesson: Lesson) => void }) {
  const [lessonDate, setLessonDate] = useState(todayIso());
  const [topic, setTopic] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const lesson = await api<Lesson>(`/teacher/groups/${groupId}/lessons`, {
        method: "POST",
        body: { lesson_date: lessonDate, topic: topic || null },
      });
      setTopic("");
      onCreated(lesson);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      <Field label="Дата" htmlFor="lesson-date">
        <Input id="lesson-date" type="date" required value={lessonDate} onChange={(e) => setLessonDate(e.target.value)} />
      </Field>
      <Field label="Тема занятия" htmlFor="lesson-topic">
        <Input id="lesson-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Например, Циклы в Python" />
      </Field>
      <Button type="submit" variant="outline" className="w-full" disabled={busy}>
        {busy ? "Создание…" : "Добавить занятие"}
      </Button>
    </form>
  );
}

function GroupJournal() {
  const groupId = useNumericParam("groupId");
  const journal = useApi(async () => api<JournalData>(`/teacher/groups/${requireId(groupId)}/journal`), [groupId]);
  const lessons = useApi(async () => api<Lesson[]>(`/teacher/groups/${requireId(groupId)}/lessons`), [groupId]);
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  async function exportCsv() {
    setExportError(null);
    try {
      await downloadFile(`/teacher/groups/${groupId}/journal/export`, `journal-group-${groupId}.csv`);
    } catch (err) {
      setExportError(errorMessage(err));
    }
  }

  const data = journal.data;

  return (
    <>
      <PageHeader
        title={data ? `Журнал группы ${data.group.name}` : "Журнал группы"}
        description={data ? `${data.group.specialty_code} · курс ${data.group.course}` : undefined}
        actions={
          <>
            <Button variant="outline" onClick={() => void exportCsv()}>
              Экспорт CSV
            </Button>
            <Link href={`/teacher/groups/detail?id=${groupId}`} className={cn(buttonVariants({ variant: "outline" }))}>
              Группа и студенты
            </Link>
          </>
        }
      />
      <ErrorAlert error={exportError} />
      <ErrorAlert error={journal.error} onRetry={journal.reload} />
      {journal.loading ? <LoadingBlock /> : null}

      {data ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Успеваемость</CardTitle>
              <CardDescription>
                Число — оценка. «на проверке» — работа отправлена, оценки ещё нет. Пусто — не сдано.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {data.students.length === 0 ? (
                <div className="p-5">
                  <Alert variant="warning">В группе нет студентов.</Alert>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="sticky left-0 bg-slate-50">Студент</TableHead>
                      {data.assignments.map((assignment) => (
                        <TableHead key={assignment.id} className="min-w-36">
                          <div>{assignment.title}</div>
                          <div className="font-normal text-slate-500">
                            {labelOf(TASK_KIND_LABELS, assignment.task_kind)} · макс. {assignment.max_score}
                          </div>
                        </TableHead>
                      ))}
                      <TableHead>Посещаемость</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.students.map((student) => (
                      <TableRow key={student.id}>
                        <TableCell className="sticky left-0 whitespace-nowrap bg-white font-medium">{student.full_name}</TableCell>
                        {student.grades.map((cell) => {
                          const assignment = data.assignments.find((item) => item.id === cell.assignment_id);
                          return (
                            <TableCell key={cell.assignment_id}>
                              {cell.status === "graded" ? (
                                <span className="font-semibold text-emerald-700">
                                  {cell.score}
                                  <span className="font-normal text-slate-400"> / {assignment?.max_score}</span>
                                </span>
                              ) : cell.status === "submitted" ? (
                                <Badge variant="warning">на проверке</Badge>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </TableCell>
                          );
                        })}
                        <TableCell>
                          {student.attendance_percent !== null ? (
                            <span className={cn("font-medium", student.attendance_percent < 60 ? "text-red-700" : "text-slate-800")}>
                              {student.attendance_percent}%
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                          <div className="text-xs text-slate-500">
                            {student.attended} из {student.total_lessons}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>Занятия</CardTitle>
                <CardDescription>Выберите занятие, чтобы отметить посещаемость.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ErrorAlert error={lessons.error} onRetry={lessons.reload} />
                {lessons.data && lessons.data.length === 0 ? <p className="text-sm text-slate-500">Занятий пока нет.</p> : null}
                <ul className="space-y-1">
                  {lessons.data?.map((lesson) => (
                    <li key={lesson.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedLessonId(lesson.id)}
                        className={cn(
                          "w-full rounded-md px-3 py-2 text-left text-sm transition-colors",
                          selectedLessonId === lesson.id ? "bg-slate-900 text-white" : "hover:bg-slate-100",
                        )}
                      >
                        <span className="font-medium">{formatDate(lesson.lesson_date)}</span>
                        {lesson.topic ? <span className="block text-xs opacity-80">{lesson.topic}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
                <LessonForm
                  groupId={requireId(groupId)}
                  onCreated={(lesson) => {
                    setSelectedLessonId(lesson.id);
                    lessons.reload();
                  }}
                />
              </CardContent>
            </Card>

            {selectedLessonId !== null ? (
              <AttendancePanel key={selectedLessonId} lessonId={selectedLessonId} onSaved={journal.reload} />
            ) : (
              <Alert variant="default">Выберите занятие слева или создайте новое.</Alert>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function GroupJournalPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <GroupJournal />
    </Suspense>
  );
}
