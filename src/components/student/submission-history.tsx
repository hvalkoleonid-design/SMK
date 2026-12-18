"use client";

import Link from "next/link";
import { ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { VERDICT_LABELS, formatDate, labelOf } from "@/lib/labels";
import { useApi } from "@/lib/use-api";
import type { SubmissionView } from "@/lib/types";

/** Все попытки студента по заданию. refreshKey меняется после отправки, чтобы список обновился. */
export function SubmissionHistory({ assignmentId, refreshKey }: { assignmentId: number; refreshKey: number }) {
  const items = useApi(
    () => api<SubmissionView[]>(`/student/assignments/${assignmentId}/submissions`),
    [assignmentId, refreshKey],
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Мои попытки</CardTitle>
        <CardDescription>Откройте попытку, чтобы увидеть отчёт проверки.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <ErrorAlert error={items.error} onRetry={items.reload} />
        {items.loading && !items.data ? <LoadingBlock text="Загрузка попыток…" /> : null}
        {items.data && items.data.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-slate-500">Попыток пока нет.</p>
        ) : null}
        {items.data && items.data.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>№</TableHead>
                <TableHead>Результат</TableHead>
                <TableHead>Оценка</TableHead>
                <TableHead>Отправлено</TableHead>
                <TableHead className="text-right">&nbsp;</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.data.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.attempt_no}</TableCell>
                  <TableCell>
                    {item.verdict ? (
                      <Badge variant={item.verdict === "accepted" ? "success" : "destructive"}>
                        {labelOf(VERDICT_LABELS, item.verdict)}
                      </Badge>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>{item.grade ?? <span className="text-slate-400">—</span>}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{formatDate(item.submitted_at)}</TableCell>
                  <TableCell className="text-right">
                    <Link className="text-sm underline" href={`/student/submissions/detail?id=${item.id}`}>
                      Отчёт
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </CardContent>
    </Card>
  );
}
