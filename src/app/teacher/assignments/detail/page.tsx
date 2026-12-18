"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState, ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import {
  SUBMISSION_STATUS_LABELS,
  TASK_KIND_LABELS,
  VERDICT_LABELS,
  formatDate,
  labelOf,
} from "@/lib/labels";
import { requireId, useNumericParam } from "@/lib/route-params";
import { useApi } from "@/lib/use-api";
import type { Assignment, Group, SubmissionItem } from "@/lib/types";
import { cn } from "@/lib/utils";

function verdictVariant(verdict: string | null) {
  if (!verdict) return "outline" as const;
  return verdict === "accepted" ? ("success" as const) : ("destructive" as const);
}

function AssignmentSubmissions() {
  const assignmentId = useNumericParam("id");
  const [groupId, setGroupId] = useState("");
  const [status, setStatus] = useState("");
  const [latestOnly, setLatestOnly] = useState(true);

  const assignment = useApi(async () => api<Assignment>(`/teacher/assignments/${requireId(assignmentId)}`), [assignmentId]);
  const groups = useApi(() => api<Group[]>("/teacher/groups"), []);
  const submissions = useApi(
    async () =>
      api<SubmissionItem[]>(`/teacher/assignments/${requireId(assignmentId)}/submissions`, {
        query: { group_id: groupId ? Number(groupId) : null, status: status || null, latest_only: latestOnly },
      }),
    [assignmentId, groupId, status, latestOnly],
  );

  const data = submissions.data ?? [];
  const graded = data.filter((item) => item.status === "graded").length;
  const groupsForSpecialty = (groups.data ?? []).filter((group) => group.specialty_code === assignment.data?.specialty_code);

  return (
    <>
      <PageHeader
        title="Работы студентов"
        description={
          assignment.data
            ? `${assignment.data.specialty_code} · ${labelOf(TASK_KIND_LABELS, assignment.data.task_kind)} · максимум ${assignment.data.max_score} баллов`
            : undefined
        }
        actions={
          assignment.data ? (
            <Link
              href={`/teacher/materials/detail?id=${assignment.data.material_id}`}
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              ← К материалу и тестам
            </Link>
          ) : null
        }
      />
      <ErrorAlert error={assignment.error} onRetry={assignment.reload} />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select className="w-auto min-w-52" aria-label="Группа" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
          <option value="">Все группы</option>
          {groupsForSpecialty.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </Select>
        <Select className="w-auto min-w-44" aria-label="Статус" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Любой статус</option>
          {Object.entries(SUBMISSION_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={latestOnly} onChange={(e) => setLatestOnly(e.target.checked)} />
          Только последняя попытка
        </label>
        <span className="ml-auto text-sm text-slate-500">
          Работ: {data.length}, оценено: {graded}
        </span>
      </div>

      <ErrorAlert error={submissions.error} onRetry={submissions.reload} />
      {submissions.loading ? <LoadingBlock /> : null}
      {submissions.data && data.length === 0 ? <EmptyState text="Работ по этому заданию пока нет." /> : null}

      {data.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Отправленные решения</CardTitle>
            <CardDescription>Откройте работу, чтобы посмотреть код или документ и выставить оценку.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Студент</TableHead>
                  <TableHead>Группа</TableHead>
                  <TableHead>Попытка</TableHead>
                  <TableHead>Статус</TableHead>
                  <TableHead>Автопроверка</TableHead>
                  <TableHead>Оценка</TableHead>
                  <TableHead>Отправлено</TableHead>
                  <TableHead className="text-right">&nbsp;</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.student.full_name}</TableCell>
                    <TableCell>{item.student.group_name ?? "—"}</TableCell>
                    <TableCell>{item.attempt_no}</TableCell>
                    <TableCell>
                      <Badge variant={item.status === "graded" ? "success" : "secondary"}>
                        {labelOf(SUBMISSION_STATUS_LABELS, item.status)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {item.verdict ? (
                        <Badge variant={verdictVariant(item.verdict)}>{labelOf(VERDICT_LABELS, item.verdict)}</Badge>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </TableCell>
                    <TableCell>{item.grade !== null ? item.grade : <span className="text-slate-400">—</span>}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-slate-600">{formatDate(item.submitted_at)}</TableCell>
                    <TableCell className="text-right">
                      <Link
                        href={`/teacher/submissions/detail?id=${item.id}`}
                        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                      >
                        Открыть
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

export default function AssignmentSubmissionsPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <AssignmentSubmissions />
    </Suspense>
  );
}
