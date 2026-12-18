"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CodeWorkspace } from "@/components/student/code-workspace";
import { SubmissionHistory } from "@/components/student/submission-history";
import { api, errorMessage } from "@/lib/api";
import { buildInitialData } from "@/lib/document-form";
import { DOC_TYPE_LABELS, GRADE_STATUS_LABELS, TASK_KIND_LABELS, labelOf, formatDate } from "@/lib/labels";
import { requireId, useNumericParam } from "@/lib/route-params";
import { useApi } from "@/lib/use-api";
import type { DocTemplate, StudentAssignment, StudentDocument } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Задание на документ: открывает существующий черновик по заданию или создаёт новый. */
function DocumentTask({ assignment }: { assignment: StudentAssignment }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const docType = assignment.document_type;

  async function openConstructor() {
    if (!docType) return;
    setBusy(true);
    setError(null);
    try {
      const existing = await api<StudentDocument[]>("/student/documents", { query: { doc_type: docType } });
      const found = existing.find((item) => item.assignment_id === assignment.id);
      if (found) {
        router.push(`/student/documents/detail?id=${found.id}`);
        return;
      }
      const template = await api<DocTemplate>(`/documents/templates/${docType}`);
      const created = await api<StudentDocument>("/student/documents", {
        method: "POST",
        body: {
          doc_type: docType,
          title: `${template.title}: ${assignment.material_title}`.slice(0, 200),
          data: buildInitialData(template),
          assignment_id: assignment.id,
        },
      });
      router.push(`/student/documents/detail?id=${created.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const status = assignment.my_status;
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Card>
        <CardHeader>
          <CardTitle>Задание</CardTitle>
          <CardDescription>
            Составьте документ «{docType ? labelOf(DOC_TYPE_LABELS, docType) : "—"}» в конструкторе. Система проверит его
            по правилам и подсветит ошибки.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{assignment.statement}</p>
          {error ? <Alert variant="destructive">{error}</Alert> : null}
          <Button onClick={() => void openConstructor()} disabled={busy || !docType}>
            {busy ? "Открытие…" : "Открыть конструктор документа"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Мой статус</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={status.status === "graded" ? "success" : status.status === "submitted" ? "warning" : "secondary"}>
              {labelOf(GRADE_STATUS_LABELS, status.status)}
            </Badge>
            <span className="text-slate-600">Попыток: {status.attempts}</span>
          </div>
          {assignment.deadline ? <p className="text-slate-600">Срок: {formatDate(assignment.deadline)}</p> : null}
          {status.score !== null ? (
            <p className="font-semibold">
              Оценка: {status.score} из {assignment.max_score}
            </p>
          ) : null}
          {status.feedback ? (
            <div className="rounded-md bg-slate-50 p-3">
              <p className="mb-1 text-xs font-medium text-slate-500">Комментарий преподавателя</p>
              <p className="whitespace-pre-wrap">{status.feedback}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function AssignmentView() {
  const assignmentId = useNumericParam("id");
  const assignment = useApi(
    async () => api<StudentAssignment>(`/student/assignments/${requireId(assignmentId)}`),
    [assignmentId],
  );
  const [refreshKey, setRefreshKey] = useState(0);
  const data = assignment.data;

  return (
    <>
      <ErrorAlert error={assignment.error} onRetry={assignment.reload} />
      {!data && assignment.loading ? <LoadingBlock text="Загрузка задания…" /> : null}

      {data ? (
        <>
          <PageHeader
            title={data.material_title}
            description={`${labelOf(TASK_KIND_LABELS, data.task_kind)} · ${data.specialty_code} · максимум ${data.max_score} баллов`}
            actions={
              <Link
                href={`/student/materials/detail?id=${data.material_id}`}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                ← К материалу
              </Link>
            }
          />

          {data.task_kind === "document" ? (
            <DocumentTask assignment={data} />
          ) : (
            <CodeWorkspace
              assignment={data}
              onSubmitted={() => {
                assignment.reload();
                setRefreshKey((value) => value + 1);
              }}
            />
          )}

          <div className="mt-6">
            <SubmissionHistory assignmentId={data.id} refreshKey={refreshKey} />
          </div>
        </>
      ) : null}
    </>
  );
}

export default function StudentAssignmentPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <AssignmentView />
    </Suspense>
  );
}
