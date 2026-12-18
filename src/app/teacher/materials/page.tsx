"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState, ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { MATERIAL_KIND_LABELS, SPECIALTY_OPTIONS, labelOf } from "@/lib/labels";
import type { Specialty } from "@/lib/profile";
import { useApi } from "@/lib/use-api";
import type { Group, Material, MaterialKind } from "@/lib/types";
import { cn } from "@/lib/utils";

function CreateMaterialDialog({ open, onClose, groups }: { open: boolean; onClose: () => void; groups: Group[] }) {
  const router = useRouter();
  const [kind, setKind] = useState<MaterialKind>("lecture");
  const [title, setTitle] = useState("");
  const [specialty, setSpecialty] = useState<Specialty>("09.02.07");
  const [groupId, setGroupId] = useState("");
  const [description, setDescription] = useState("");
  const [textContent, setTextContent] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const groupsForSpecialty = groups.filter((group) => group.specialty_code === specialty);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api<Material>("/teacher/materials", {
        method: "POST",
        body: {
          kind,
          title,
          specialty_code: specialty,
          group_id: groupId ? Number(groupId) : null,
          description: description || null,
          text_content: kind === "lecture" ? textContent : null,
          video_url: kind === "video" ? videoUrl : null,
        },
      });
      router.push(`/teacher/materials/detail?id=${created.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Новый материал" description="Лекция, видео или практическое задание.">
      <form onSubmit={submit} className="space-y-4">
        {error ? <Alert variant="destructive">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Тип" htmlFor="m-kind">
            <Select id="m-kind" value={kind} onChange={(e) => setKind(e.target.value as MaterialKind)}>
              {Object.entries(MATERIAL_KIND_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Специальность" htmlFor="m-spec">
            <Select
              id="m-spec"
              value={specialty}
              onChange={(e) => {
                setSpecialty(e.target.value as Specialty);
                setGroupId("");
              }}
            >
              {SPECIALTY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Название" htmlFor="m-title">
          <Input id="m-title" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Группа" htmlFor="m-group" hint="Пусто — материал видят все группы специальности">
          <Select id="m-group" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Вся специальность</option>
            {groupsForSpecialty.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Описание" htmlFor="m-desc">
          <Textarea id="m-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {kind === "lecture" ? (
          <Field label="Текст лекции" htmlFor="m-text" hint="Markdown. PDF можно прикрепить после создания.">
            <Textarea id="m-text" required rows={6} value={textContent} onChange={(e) => setTextContent(e.target.value)} />
          </Field>
        ) : null}
        {kind === "video" ? (
          <Field label="Ссылка на видео" htmlFor="m-video">
            <Input
              id="m-video"
              type="url"
              required
              placeholder="https://…"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
            />
          </Field>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" disabled={busy || title.trim() === ""}>
            {busy ? "Создание…" : "Создать"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function MaterialsPage() {
  const [specialty, setSpecialty] = useState<string>("");
  const [kind, setKind] = useState<string>("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const materials = useApi(
    () =>
      api<Material[]>("/teacher/materials", {
        query: { specialty: specialty || null, kind: kind || null },
      }),
    [specialty, kind],
  );
  const groups = useApi(() => api<Group[]>("/teacher/groups"), []);
  const groupName = new Map((groups.data ?? []).map((group) => [group.id, group.name]));

  async function remove(material: Material) {
    if (!window.confirm(`Удалить материал «${material.title}»? Задание и файл тоже будут удалены.`)) return;
    setError(null);
    try {
      await api(`/teacher/materials/${material.id}`, { method: "DELETE" });
      materials.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <PageHeader
        title="Материалы и задания"
        description="Лекции, видео и практические задания. Практика может содержать задание с тестами."
        actions={<Button onClick={() => setCreating(true)}>Новый материал</Button>}
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <Select className="w-auto min-w-56" aria-label="Специальность" value={specialty} onChange={(e) => setSpecialty(e.target.value)}>
          <option value="">Все специальности</option>
          {SPECIALTY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.value}
            </option>
          ))}
        </Select>
        <Select className="w-auto min-w-44" aria-label="Тип" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Все типы</option>
          {Object.entries(MATERIAL_KIND_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </div>

      <ErrorAlert error={error ?? materials.error} onRetry={materials.reload} />
      {materials.loading ? <LoadingBlock /> : null}
      {materials.data && materials.data.length === 0 ? <EmptyState text="Материалов пока нет." /> : null}

      {materials.data && materials.data.length > 0 ? (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Название</TableHead>
                <TableHead>Тип</TableHead>
                <TableHead>Специальность / группа</TableHead>
                <TableHead>Содержимое</TableHead>
                <TableHead className="text-right">Действия</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {materials.data.map((material) => (
                <TableRow key={material.id}>
                  <TableCell className="font-medium">{material.title}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{labelOf(MATERIAL_KIND_LABELS, material.kind)}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-slate-600">
                    {material.specialty_code}
                    <br />
                    {material.group_id ? groupName.get(material.group_id) ?? `группа #${material.group_id}` : "вся специальность"}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {material.has_file ? <Badge variant="info">PDF</Badge> : null}
                      {material.assignment_id ? <Badge variant="success">задание</Badge> : null}
                      {material.video_url ? <Badge variant="secondary">видео</Badge> : null}
                      {material.text_content ? <Badge variant="secondary">текст</Badge> : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Link href={`/teacher/materials/detail?id=${material.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                        Открыть
                      </Link>
                      <Button variant="ghost" size="sm" onClick={() => void remove(material)}>
                        Удалить
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : null}

      <CreateMaterialDialog open={creating} onClose={() => setCreating(false)} groups={groups.data ?? []} />
    </>
  );
}
