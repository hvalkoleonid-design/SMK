"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { CheckReportView } from "@/components/common/check-report";
import { PageHeader } from "@/components/common/page-header";
import { ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import {
  DOC_TYPE_LABELS,
  LANGUAGE_LABELS,
  SUBMISSION_STATUS_LABELS,
  VERDICT_LABELS,
  formatDate,
  labelOf,
} from "@/lib/labels";
import { requireId, useNumericParam } from "@/lib/route-params";
import { useApi } from "@/lib/use-api";
import type { Assignment, DocumentInfo, Grade, SubmissionDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

interface LastCheckIssue {
  field: string;
  code: string;
  severity: "error" | "warning";
  message: string;
}

function DocumentCard({ document }: { document: DocumentInfo }) {
  const issues = (document.last_check?.issues as LastCheckIssue[] | undefined) ?? [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{document.title}</CardTitle>
        <CardDescription>{labelOf(DOC_TYPE_LABELS, document.doc_type)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <pre className="max-h-96 overflow-auto rounded-lg bg-slate-50 p-4 font-mono text-xs">
          {JSON.stringify(document.data, null, 2)}
        </pre>
        {document.last_check ? (
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-800">
              Автопроверка студента:{" "}
              {document.last_check.valid ? (
                <Badge variant="success">без ошибок</Badge>
              ) : (
                <Badge variant="destructive">есть ошибки</Badge>
              )}
            </p>
            {issues.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Поле</TableHead>
                    <TableHead>Код</TableHead>
                    <TableHead>Замечание</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {issues.map((issue, index) => (
                    <TableRow key={index}>
                      <TableCell>
                        <code className="font-mono text-xs">{issue.field}</code>
                      </TableCell>
                      <TableCell>
                        <Badge variant={issue.severity === "error" ? "destructive" : "warning"}>{issue.code}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">{issue.message}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function GradeForm({ detail, maxScore, onSaved }: { detail: SubmissionDetail; maxScore: number; onSaved: () => void }) {
  const [score, setScore] = useState(detail.grade ? String(detail.grade.score) : "");
  const [feedback, setFeedback] = useState(detail.grade?.feedback ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api<Grade>(`/teacher/submissions/${detail.id}/grade`, {
        method: "PUT",
        body: { score: Number(score), feedback: feedback || null },
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {saved ? <Alert variant="success">Оценка сохранена</Alert> : null}
      <Field label={`Оценка (от 0 до ${maxScore})`} htmlFor="grade-score">
        <Input
          id="grade-score"
          type="number"
          min={0}
          max={maxScore}
          step={0.5}
          required
          value={score}
          onChange={(e) => setScore(e.target.value)}
        />
      </Field>
      <Field label="Фидбек студенту" htmlFor="grade-feedback">
        <Textarea id="grade-feedback" rows={5} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
      </Field>
      <div className="flex items-center justify-between gap-3">
        {detail.grade ? (
          <span className="text-xs text-slate-500">Оценка выставлена {formatDate(detail.grade.graded_at)}</span>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={busy || score === ""}>
          {busy ? "Сохранение…" : detail.grade ? "Обновить оценку" : "Выставить оценку"}
        </Button>
      </div>
    </form>
  );
}

function SubmissionReview() {
  const submissionId = useNumericParam("id");
  const detail = useApi(
    async () => api<SubmissionDetail>(`/teacher/submissions/${requireId(submissionId)}`),
    [submissionId],
  );
  const assignment = useApi(
    async () => (detail.data ? api<Assignment>(`/teacher/assignments/${detail.data.assignment_id}`) : null),
    [detail.data?.assignment_id],
  );

  const data = detail.data;
  const maxScore = assignment.data?.max_score ?? 100;

  return (
    <>
      <ErrorAlert error={detail.error} onRetry={detail.reload} />
      {detail.loading || !data ? <LoadingBlock /> : null}

      {data ? (
        <>
          <PageHeader
            title={data.student.full_name}
            description={`${data.assignment_title} · попытка ${data.attempt_no} · отправлено ${formatDate(data.submitted_at)}${
              data.student.group_name ? ` · группа ${data.student.group_name}` : ""
            }`}
            actions={
              <>
                <Badge variant={data.status === "graded" ? "success" : "secondary"}>
                  {labelOf(SUBMISSION_STATUS_LABELS, data.status)}
                </Badge>
                {assignment.data ? (
                  <Link
                    href={`/teacher/assignments/detail?id=${assignment.data.id}`}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                  >
                    ← Все работы
                  </Link>
                ) : null}
              </>
            }
          />

          <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
            <div className="space-y-6">
              {data.document ? <DocumentCard document={data.document} /> : null}

              {data.source_code !== null ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Код решения</CardTitle>
                    <CardDescription>{data.language ? labelOf(LANGUAGE_LABELS, data.language) : ""}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <pre className="max-h-[480px] overflow-auto rounded-lg bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                      {data.source_code}
                    </pre>
                  </CardContent>
                </Card>
              ) : null}

              {data.check_report ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Отчёт автопроверки</CardTitle>
                    <CardDescription>Скрытые тесты здесь видны только преподавателю.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <CheckReportView report={data.check_report} />
                  </CardContent>
                </Card>
              ) : null}
            </div>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Оценка</CardTitle>
                  <CardDescription>
                    {data.grade ? `Текущая оценка: ${data.grade.score} из ${maxScore}` : "Оценка ещё не выставлена"}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <GradeForm key={data.id} detail={data} maxScore={maxScore} onSaved={detail.reload} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Попытки</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>№</TableHead>
                        <TableHead>Результат</TableHead>
                        <TableHead>Время</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.attempts.map((attempt) => (
                        <TableRow key={attempt.id} className={cn(attempt.id === data.id && "bg-slate-50")}>
                          <TableCell>
                            {attempt.id === data.id ? (
                              <span className="font-semibold">{attempt.attempt_no}</span>
                            ) : (
                              <Link className="underline" href={`/teacher/submissions/detail?id=${attempt.id}`}>
                                {attempt.attempt_no}
                              </Link>
                            )}
                          </TableCell>
                          <TableCell>{attempt.verdict ? labelOf(VERDICT_LABELS, attempt.verdict) : "—"}</TableCell>
                          <TableCell className="whitespace-nowrap text-xs">{formatDate(attempt.submitted_at)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}

export default function SubmissionReviewPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <SubmissionReview />
    </Suspense>
  );
}
