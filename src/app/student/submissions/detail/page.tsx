"use client";

import Link from "next/link";
import { Suspense } from "react";
import { CheckReportView } from "@/components/common/check-report";
import { PageHeader } from "@/components/common/page-header";
import { ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { LANGUAGE_LABELS, VERDICT_LABELS, formatDate, labelOf } from "@/lib/labels";
import { requireId, useNumericParam } from "@/lib/route-params";
import { useApi } from "@/lib/use-api";
import type { CheckReport, StudentSubmissionDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Отчёт автопроверки кода имеет поле tests; отчёт документа — нет. */
function isCheckReport(value: unknown): value is CheckReport {
  return typeof value === "object" && value !== null && Array.isArray((value as { tests?: unknown }).tests);
}

function SubmissionView() {
  const id = useNumericParam("id");
  const detail = useApi(async () => api<StudentSubmissionDetail>(`/student/submissions/${requireId(id)}`), [id]);
  const data = detail.data;

  return (
    <>
      <ErrorAlert error={detail.error} onRetry={detail.reload} />
      {!data && detail.loading ? <LoadingBlock /> : null}

      {data ? (
        <>
          <PageHeader
            title={`Попытка ${data.attempt_no}`}
            description={`Отправлено ${formatDate(data.submitted_at)}${data.checked_at ? ` · проверено ${formatDate(data.checked_at)}` : ""}`}
            actions={
              <Link
                href={`/student/assignments/detail?id=${data.assignment_id}`}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                ← К заданию
              </Link>
            }
          />

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0 space-y-6">
              {isCheckReport(data.check_report) ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Отчёт проверки</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CheckReportView report={data.check_report} />
                  </CardContent>
                </Card>
              ) : null}

              {data.document_id ? (
                <Alert variant="default">
                  Документ отправлен на проверку.{" "}
                  <Link className="underline" href={`/student/documents/detail?id=${data.document_id}`}>
                    Открыть документ
                  </Link>
                </Alert>
              ) : null}

              {data.source_code ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Код решения</CardTitle>
                    <p className="text-sm text-slate-500">{data.language ? labelOf(LANGUAGE_LABELS, data.language) : ""}</p>
                  </CardHeader>
                  <CardContent>
                    <pre className="max-h-[480px] overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                      {data.source_code}
                    </pre>
                  </CardContent>
                </Card>
              ) : null}
            </div>

            <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
              <Card>
                <CardHeader>
                  <CardTitle>Итог</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  {data.verdict ? (
                    <Badge variant={data.verdict === "accepted" ? "success" : "destructive"}>
                      {labelOf(VERDICT_LABELS, data.verdict)}
                    </Badge>
                  ) : null}
                  {data.grade !== null ? (
                    <p className="font-semibold text-slate-900">Оценка: {data.grade}</p>
                  ) : (
                    <p className="text-slate-500">Оценка ещё не выставлена</p>
                  )}
                  {data.feedback ? (
                    <div className="rounded-md bg-slate-50 p-3">
                      <p className="mb-1 text-xs font-medium text-slate-500">Комментарий преподавателя</p>
                      <p className="whitespace-pre-wrap">{data.feedback}</p>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </aside>
          </div>
        </>
      ) : null}
    </>
  );
}

export default function StudentSubmissionPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <SubmissionView />
    </Suspense>
  );
}
