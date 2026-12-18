"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState, ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { buildInitialData } from "@/lib/document-form";
import { DOC_TYPE_LABELS, formatDate, labelOf } from "@/lib/labels";
import { useApi } from "@/lib/use-api";
import type { DocTemplate, StudentDocument } from "@/lib/types";
import { cn } from "@/lib/utils";

function checkBadge(doc: StudentDocument) {
  if (!doc.last_check) return <Badge variant="outline">не проверялся</Badge>;
  return doc.last_check.valid ? <Badge variant="success">без ошибок</Badge> : <Badge variant="destructive">есть ошибки</Badge>;
}

/** Список документов студента и создание нового черновика по шаблону. */
export default function StudentDocumentsPage() {
  const router = useRouter();
  const documents = useApi(() => api<StudentDocument[]>("/student/documents"), []);
  const templates = useApi(() => api<DocTemplate[]>("/documents/templates"), []);
  const [creating, setCreating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function create(template: DocTemplate) {
    setCreating(template.doc_type);
    setError(null);
    try {
      const created = await api<StudentDocument>("/student/documents", {
        method: "POST",
        body: { doc_type: template.doc_type, title: template.title, data: buildInitialData(template) },
      });
      router.push(`/student/documents/detail?id=${created.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setCreating(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Конструктор документов"
        description="Составляйте документы по формам. Проверка подсвечивает ошибки прямо в полях, после этого документ можно отправить преподавателю."
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Новый документ</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {templates.error ? <div className="sm:col-span-2 xl:col-span-3"><ErrorAlert error={templates.error} onRetry={templates.reload} /></div> : null}
          {templates.data?.map((template) => (
            <button
              key={template.doc_type}
              type="button"
              disabled={creating !== null}
              onClick={() => void create(template)}
              className="rounded-lg border border-slate-200 bg-white p-4 text-left transition hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50"
            >
              <span className="block font-medium text-slate-900">{template.title}</span>
              <span className="mt-1 block text-xs text-slate-500">
                {creating === template.doc_type ? "Создание…" : template.description}
              </span>
            </button>
          ))}
        </CardContent>
      </Card>

      <ErrorAlert error={error} />
      <ErrorAlert error={documents.error} onRetry={documents.reload} />
      {documents.loading && !documents.data ? <LoadingBlock /> : null}
      {documents.data && documents.data.length === 0 ? (
        <EmptyState text="Документов пока нет. Выберите тип документа выше, чтобы создать черновик." />
      ) : null}

      {documents.data && documents.data.length > 0 ? (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Название</TableHead>
                <TableHead>Тип</TableHead>
                <TableHead>Статус</TableHead>
                <TableHead>Проверка</TableHead>
                <TableHead>Изменён</TableHead>
                <TableHead className="text-right">&nbsp;</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {documents.data.map((doc) => (
                <TableRow key={doc.id}>
                  <TableCell className="font-medium">{doc.title}</TableCell>
                  <TableCell className="text-xs text-slate-600">{labelOf(DOC_TYPE_LABELS, doc.doc_type)}</TableCell>
                  <TableCell>
                    {doc.is_submitted ? <Badge variant="info">отправлен</Badge> : <Badge variant="secondary">черновик</Badge>}
                  </TableCell>
                  <TableCell>{checkBadge(doc)}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{formatDate(doc.updated_at)}</TableCell>
                  <TableCell className="text-right">
                    <Link href={`/student/documents/detail?id=${doc.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                      Открыть
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : null}
    </>
  );
}
