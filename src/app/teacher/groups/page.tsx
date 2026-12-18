"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState, ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, errorMessage } from "@/lib/api";
import { SPECIALTY_OPTIONS } from "@/lib/labels";
import type { Specialty } from "@/lib/profile";
import { useApi } from "@/lib/use-api";
import type { Group } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function GroupsPage() {
  const groups = useApi(() => api<Group[]>("/teacher/groups"), []);
  const [name, setName] = useState("");
  const [specialty, setSpecialty] = useState<Specialty>("09.02.07");
  const [course, setCourse] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api<Group>("/teacher/groups", {
        method: "POST",
        body: { name, specialty_code: specialty, course: Number(course) },
      });
      setName("");
      groups.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function removeGroup(group: Group) {
    if (!window.confirm(`Удалить группу «${group.name}»? Это возможно только для пустой группы.`)) return;
    setError(null);
    try {
      await api(`/teacher/groups/${group.id}`, { method: "DELETE" });
      groups.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <>
      <PageHeader title="Группы и студенты" description="Создайте группу, затем добавьте в неё студентов вручную или импортом CSV." />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Новая группа</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createGroup} className="grid gap-4 md:grid-cols-[1fr_1fr_120px_auto] md:items-end">
            {error ? <Alert variant="destructive" className="md:col-span-4">{error}</Alert> : null}
            <Field label="Название" htmlFor="group-name">
              <Input id="group-name" required placeholder="ИС-21" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Специальность" htmlFor="group-specialty">
              <Select id="group-specialty" value={specialty} onChange={(e) => setSpecialty(e.target.value as Specialty)}>
                {SPECIALTY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Курс" htmlFor="group-course">
              <Select id="group-course" value={course} onChange={(e) => setCourse(e.target.value)}>
                {[1, 2, 3, 4].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" disabled={busy || name.trim() === ""}>
              {busy ? "Создание…" : "Создать группу"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <ErrorAlert error={groups.error} onRetry={groups.reload} />
      {groups.loading ? <LoadingBlock /> : null}
      {groups.data && groups.data.length === 0 ? <EmptyState text="Групп пока нет. Создайте первую." /> : null}

      {groups.data && groups.data.length > 0 ? (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Группа</TableHead>
                <TableHead>Специальность</TableHead>
                <TableHead>Курс</TableHead>
                <TableHead>Студентов</TableHead>
                <TableHead className="text-right">Действия</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.data.map((group) => (
                <TableRow key={group.id}>
                  <TableCell className="font-medium">{group.name}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{group.specialty_code}</Badge>
                  </TableCell>
                  <TableCell>{group.course}</TableCell>
                  <TableCell>{group.students_count}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Link href={`/teacher/groups/detail?id=${group.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                        Открыть
                      </Link>
                      <Button variant="ghost" size="sm" onClick={() => void removeGroup(group)}>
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
    </>
  );
}
