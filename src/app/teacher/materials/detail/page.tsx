"use client";

import Link from "next/link";
import { Suspense, useRef, useState, type FormEvent } from "react";
import { AssignmentEditor } from "@/components/teacher/assignment-editor";
import { DryRunPanel } from "@/components/teacher/dry-run-panel";
import { TestsEditor } from "@/components/teacher/tests-editor";
import { PageHeader } from "@/components/common/page-header";
import { ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { api, downloadFile, errorMessage } from "@/lib/api";
import { MATERIAL_KIND_LABELS, labelOf, formatDate } from "@/lib/labels";
import { requireId, useNumericParam } from "@/lib/route-params";
import { useApi } from "@/lib/use-api";
import type { Assignment, Group, Material } from "@/lib/types";
import { cn } from "@/lib/utils";

function MaterialEditForm({ material, groups, onSaved }: { material: Material; groups: Group[]; onSaved: () => void }) {
  const [title, setTitle] = useState(material.title);
  const [description, setDescription] = useState(material.description ?? "");
  const [groupId, setGroupId] = useState(material.group_id ? String(material.group_id) : "");
  const [textContent, setTextContent] = useState(material.text_content ?? "");
  const [videoUrl, setVideoUrl] = useState(material.video_url ?? "");
  const [published, setPublished] = useState(material.is_published);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const groupsForSpecialty = groups.filter((group) => group.specialty_code === material.specialty_code);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api<Material>(`/teacher/materials/${material.id}`, {
        method: "PATCH",
        body: {
          title,
          description: description || null,
          group_id: groupId ? Number(groupId) : null,
          text_content: material.kind === "lecture" ? textContent : undefined,
          video_url: material.kind === "video" ? videoUrl : undefined,
          is_published: published,
        },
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
      {saved ? <Alert variant="success">Изменения сохранены</Alert> : null}
      <Field label="Название" htmlFor="e-title">
        <Input id="e-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Группа" htmlFor="e-group" hint="Пусто — вся специальность">
          <Select id="e-group" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Вся специальность {material.specialty_code}</option>
            {groupsForSpecialty.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </Select>
        </Field>
        <label className="mt-7 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
          Опубликован для студентов
        </label>
      </div>
      <Field label="Описание" htmlFor="e-desc">
        <Textarea id="e-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      {material.kind === "lecture" ? (
        <Field label="Текст лекции (Markdown)" htmlFor="e-text">
          <Textarea id="e-text" required rows={10} className="font-mono text-xs" value={textContent} onChange={(e) => setTextContent(e.target.value)} />
        </Field>
      ) : null}
      {material.kind === "video" ? (
        <Field label="Ссылка на видео" htmlFor="e-video">
          <Input id="e-video" type="url" required value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
        </Field>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? "Сохранение…" : "Сохранить"}
        </Button>
      </div>
    </form>
  );
}

function FileCard({ material, onChanged }: { material: Material; onChanged: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInput.current?.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    setBusy(true);
    setError(null);
    try {
      await api<Material>(`/teacher/materials/${material.id}/file`, { method: "POST", form });
      if (fileInput.current) fileInput.current.value = "";
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setError(null);
    try {
      await downloadFile(`/teacher/materials/${material.id}/file`, material.file_name ?? "material.pdf");
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>PDF-файл</CardTitle>
        <CardDescription>Файл доступен студентам группы. Загрузка заменяет предыдущий файл.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        {material.has_file ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-4 py-3">
            <span className="text-sm">{material.file_name}</span>
            <Button variant="outline" size="sm" onClick={() => void download()}>
              Скачать
            </Button>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Файл не прикреплён.</p>
        )}
        <form onSubmit={upload} className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input ref={fileInput} type="file" accept="application/pdf,.pdf" required className="text-sm" />
          <Button type="submit" variant="outline" disabled={busy}>
            {busy ? "Загрузка…" : "Загрузить PDF"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function MaterialDetail() {
  const materialId = useNumericParam("id");
  const material = useApi(async () => api<Material>(`/teacher/materials/${requireId(materialId)}`), [materialId]);
  const groups = useApi(() => api<Group[]>("/teacher/groups"), []);
  const assignment = useApi(
    async () =>
      material.data?.assignment_id ? api<Assignment>(`/teacher/assignments/${material.data.assignment_id}`) : null,
    [material.data?.assignment_id],
  );

  const data = material.data;
  const isPractice = data?.kind === "practice";

  return (
    <>
      <ErrorAlert error={material.error} onRetry={material.reload} />
      {material.loading || !data ? <LoadingBlock /> : null}

      {data ? (
        <>
          <PageHeader
            title={data.title}
            description={`${labelOf(MATERIAL_KIND_LABELS, data.kind)} · ${data.specialty_code} · обновлено ${formatDate(data.updated_at)}`}
            actions={
              <>
                <Badge variant="outline">{labelOf(MATERIAL_KIND_LABELS, data.kind)}</Badge>
                <Link href="/teacher/materials" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                  ← Ко всем материалам
                </Link>
              </>
            }
          />

          <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Основное</CardTitle>
                </CardHeader>
                <CardContent>
                  <MaterialEditForm
                    key={`${data.id}-${data.updated_at}`}
                    material={data}
                    groups={groups.data ?? []}
                    onSaved={material.reload}
                  />
                </CardContent>
              </Card>

              {data.kind !== "video" ? <FileCard material={data} onChanged={material.reload} /> : null}
            </div>

            <div className="space-y-6">
              {isPractice ? (
                assignment.loading ? (
                  <LoadingBlock text="Загрузка задания…" />
                ) : (
                  <>
                    <ErrorAlert error={assignment.error} onRetry={assignment.reload} />
                    <AssignmentEditor
                      key={assignment.data?.id ?? "new"}
                      materialId={data.id}
                      specialty={data.specialty_code}
                      assignment={assignment.data ?? null}
                      onSaved={() => {
                        assignment.reload();
                        material.reload();
                      }}
                    />
                    {assignment.data ? (
                      <>
                        <TestsEditor
                          key={`tests-${assignment.data.id}-${assignment.data.tests.length}`}
                          assignment={assignment.data}
                          onSaved={assignment.reload}
                        />
                        <DryRunPanel assignment={assignment.data} />
                        <Link
                          href={`/teacher/assignments/detail?id=${assignment.data.id}`}
                          className={cn(buttonVariants({ variant: "default" }), "w-full")}
                        >
                          Работы студентов →
                        </Link>
                      </>
                    ) : null}
                  </>
                )
              ) : (
                <Alert variant="default">
                  Задания создаются только для практических материалов. Для лекций и видео задание не нужно.
                </Alert>
              )}
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}

export default function MaterialDetailPage() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <MaterialDetail />
    </Suspense>
  );
}
