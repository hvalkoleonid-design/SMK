"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { Markdown } from "@/components/common/markdown";
import { PageHeader } from "@/components/common/page-header";
import { ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, downloadFile, errorMessage } from "@/lib/api";
import { MATERIAL_KIND_LABELS, labelOf } from "@/lib/labels";
import { requireId, useNumericParam } from "@/lib/route-params";
import { useApi } from "@/lib/use-api";
import type { Material } from "@/lib/types";
import { cn } from "@/lib/utils";

function MaterialView() {
  const id = useNumericParam("id");
  const material = useApi(async () => api<Material>(`/student/materials/${requireId(id)}`), [id]);
  const [fileError, setFileError] = useState<string | null>(null);
  const data = material.data;

  async function download() {
    if (!data) return;
    setFileError(null);
    try {
      await downloadFile(`/student/materials/${data.id}/file`, data.file_name ?? "material.pdf");
    } catch (err) {
      setFileError(errorMessage(err));
    }
  }

  const cabinet = data?.specialty_code === "38.02.01" ? "/student/economics" : "/student/cs";

  return (
    <>
      <ErrorAlert error={material.error} onRetry={material.reload} />
      {!data && material.loading ? <LoadingBlock /> : null}

      {data ? (
        <>
          <PageHeader
            title={data.title}
            description={`${labelOf(MATERIAL_KIND_LABELS, data.kind)} · ${data.specialty_code}`}
            actions={
              <Link href={cabinet} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                ← Все материалы
              </Link>
            }
          />

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            <Card>
              <CardContent className="space-y-4 p-6">
                {data.description ? <p className="text-slate-600">{data.description}</p> : null}
                {data.text_content ? <Markdown source={data.text_content} /> : null}
                {data.kind === "video" && data.video_url ? (
                  <a href={data.video_url} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "default" }))}>
                    Открыть видео ↗
                  </a>
                ) : null}
                {data.kind === "practice" && data.assignment_id === null ? (
                  <Alert variant="warning">Задание к этому материалу пока не опубликовано.</Alert>
                ) : null}
                {!data.text_content && !data.video_url && !data.has_file && data.kind !== "practice" ? (
                  <p className="text-sm text-slate-500">Содержимое пока не добавлено.</p>
                ) : null}
              </CardContent>
            </Card>

            <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start">
              <Card>
                <CardHeader>
                  <CardTitle>Материалы</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{labelOf(MATERIAL_KIND_LABELS, data.kind)}</Badge>
                    {data.has_file ? <Badge variant="info">PDF</Badge> : null}
                    {data.assignment_id ? <Badge variant="success">задание</Badge> : null}
                  </div>
                  {fileError ? <Alert variant="destructive">{fileError}</Alert> : null}
                  {data.has_file ? (
                    <button type="button" onClick={() => void download()} className={cn(buttonVariants({ variant: "outline" }), "w-full")}>
                      Скачать PDF {data.file_name ? `(${data.file_name})` : ""}
                    </button>
                  ) : null}
                  {data.assignment_id ? (
                    <Link
                      href={`/student/assignments/detail?id=${data.assignment_id}`}
                      className={cn(buttonVariants({ variant: "default" }), "w-full")}
                    >
                      Перейти к заданию →
                    </Link>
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

export default function StudentMaterialPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <MaterialView />
    </Suspense>
  );
}
