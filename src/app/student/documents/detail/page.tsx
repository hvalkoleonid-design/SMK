"use client";

import Link from "next/link";
import { Suspense } from "react";
import { DocumentEditor } from "@/components/student/document-editor";
import { PageHeader } from "@/components/common/page-header";
import { ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { DOC_TYPE_LABELS, labelOf } from "@/lib/labels";
import { requireId, useNumericParam } from "@/lib/route-params";
import { useApi } from "@/lib/use-api";
import type { DocTemplate, StudentDocument } from "@/lib/types";
import { cn } from "@/lib/utils";

function DocumentPage() {
  const id = useNumericParam("id");
  const doc = useApi(async () => api<StudentDocument>(`/student/documents/${requireId(id)}`), [id]);
  const docType = doc.data?.doc_type ?? null;
  const template = useApi(
    async () => (docType ? api<DocTemplate>(`/documents/templates/${docType}`) : null),
    [docType],
  );

  const current = doc.data;
  const form = template.data;
  const error = doc.error ?? template.error;

  return (
    <>
      <ErrorAlert error={error} onRetry={() => { doc.reload(); template.reload(); }} />
      {!error && (!current || !form) ? <LoadingBlock text="Загрузка документа…" /> : null}

      {current && form ? (
        <>
          <PageHeader
            title={current.title}
            description={labelOf(DOC_TYPE_LABELS, current.doc_type)}
            actions={
              <>
                {current.is_submitted ? <Badge variant="info">отправлен</Badge> : <Badge variant="secondary">черновик</Badge>}
                <Link href="/student/documents" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                  ← Все документы
                </Link>
                {current.assignment_id ? (
                  <Link
                    href={`/student/assignments/detail?id=${current.assignment_id}`}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                  >
                    К заданию
                  </Link>
                ) : null}
              </>
            }
          />
          <DocumentEditor key={current.id} doc={current} template={form} />
        </>
      ) : null}
    </>
  );
}

export default function StudentDocumentPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <DocumentPage />
    </Suspense>
  );
}
