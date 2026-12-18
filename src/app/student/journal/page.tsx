"use client";

import { PageHeader } from "@/components/common/page-header";
import { EmptyState, ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { ATTENDANCE_LABELS, GRADE_STATUS_LABELS, formatDate, labelOf } from "@/lib/labels";
import { useApi } from "@/lib/use-api";
import type { GradeItem, MyAttendance } from "@/lib/types";

export default function StudentJournalPage() {
  const grades = useApi(() => api<GradeItem[]>("/student/grades"), []);
  const attendance = useApi(() => api<MyAttendance>("/student/attendance"), []);

  const graded = grades.data?.filter((item) => item.status === "graded") ?? [];
  const averagePercent =
    graded.length > 0
      ? Math.round((graded.reduce((sum, item) => sum + ((item.score ?? 0) / item.max_score) * 100, 0) / graded.length) * 10) / 10
      : null;

  return (
    <>
      <PageHeader title="Оценки и посещаемость" description="Ваши результаты по заданиям и отметки о посещении занятий." />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Оценено заданий</CardDescription>
            <CardTitle className="text-3xl">
              {grades.data ? `${graded.length} из ${grades.data.length}` : "—"}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Средний балл, % от максимума</CardDescription>
            <CardTitle className="text-3xl">{averagePercent !== null ? `${averagePercent}%` : "—"}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Посещаемость</CardDescription>
            <CardTitle className="text-3xl">
              {attendance.data?.attendance_percent !== null && attendance.data?.attendance_percent !== undefined
                ? `${attendance.data.attendance_percent}%`
                : "—"}
            </CardTitle>
            {attendance.data ? (
              <CardDescription>
                {attendance.data.attended} из {attendance.data.total_lessons} занятий
              </CardDescription>
            ) : null}
          </CardHeader>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Оценки</CardTitle>
          <CardDescription>Комментарии преподавателя видны под каждой оценкой.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <ErrorAlert error={grades.error} onRetry={grades.reload} />
          {grades.loading && !grades.data ? <LoadingBlock /> : null}
          {grades.data && grades.data.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-slate-500">Заданий пока нет.</p>
          ) : null}
          {grades.data && grades.data.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Задание</TableHead>
                  <TableHead>Статус</TableHead>
                  <TableHead>Балл</TableHead>
                  <TableHead>Комментарий</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {grades.data.map((item) => (
                  <TableRow key={item.assignment_id}>
                    <TableCell className="font-medium">{item.assignment_title}</TableCell>
                    <TableCell>
                      <Badge
                        variant={item.status === "graded" ? "success" : item.status === "submitted" ? "warning" : "outline"}
                      >
                        {labelOf(GRADE_STATUS_LABELS, item.status)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {item.score !== null ? (
                        <span className="font-semibold">
                          {item.score}
                          <span className="font-normal text-slate-400"> / {item.max_score}</span>
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-md whitespace-pre-wrap text-sm text-slate-700">
                      {item.feedback ?? <span className="text-slate-300">—</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Занятия</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ErrorAlert error={attendance.error} onRetry={attendance.reload} />
          {attendance.data && attendance.data.items.length === 0 ? (
            <div className="p-5">
              <EmptyState text="Занятий в вашей группе пока нет." />
            </div>
          ) : null}
          {attendance.data && attendance.data.items.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Дата</TableHead>
                  <TableHead>Тема</TableHead>
                  <TableHead>Отметка</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {attendance.data.items.map((item) => (
                  <TableRow key={item.lesson_id}>
                    <TableCell className="whitespace-nowrap">{formatDate(item.lesson_date)}</TableCell>
                    <TableCell>{item.topic ?? "—"}</TableCell>
                    <TableCell>
                      {item.status ? (
                        <Badge
                          variant={
                            item.status === "present"
                              ? "success"
                              : item.status === "absent"
                                ? "destructive"
                                : item.status === "late"
                                  ? "warning"
                                  : "outline"
                          }
                        >
                          {labelOf(ATTENDANCE_LABELS, item.status)}
                        </Badge>
                      ) : (
                        <span className="text-slate-400">не отмечено</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}
