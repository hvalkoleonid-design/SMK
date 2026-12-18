"use client";

import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorAlert } from "@/components/common/state";
import { PageHeader } from "@/components/common/page-header";
import { api } from "@/lib/api";
import { useStoredProfile } from "@/lib/profile";
import { useApi } from "@/lib/use-api";
import type { Group, Material } from "@/lib/types";

const SECTIONS = [
  { href: "/teacher/groups", title: "Группы и студенты", text: "Создание групп, добавление студентов, импорт списков из CSV." },
  { href: "/teacher/materials", title: "Материалы и задания", text: "Лекции (текст и PDF), видео, практические задания и тесты." },
  { href: "/teacher/journal", title: "Журнал", text: "Оценки по заданиям, посещаемость занятий, экспорт в CSV." },
];

export default function TeacherDashboard() {
  const profile = useStoredProfile();
  const groups = useApi(() => api<Group[]>("/teacher/groups"), []);
  const materials = useApi(() => api<Material[]>("/teacher/materials"), []);
  const students = groups.data?.reduce((sum, group) => sum + group.students_count, 0) ?? 0;

  return (
    <>
      <PageHeader
        title={profile ? `Здравствуйте, ${profile.fullName}` : "Кабинет преподавателя"}
        description="Управляйте группами, материалами и заданиями, проверяйте работы и ведите журнал."
      />
      <ErrorAlert error={groups.error ?? materials.error} onRetry={() => { groups.reload(); materials.reload(); }} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Групп</CardDescription>
            <CardTitle className="text-3xl">{groups.data?.length ?? "—"}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Студентов</CardDescription>
            <CardTitle className="text-3xl">{groups.data ? students : "—"}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Материалов</CardDescription>
            <CardTitle className="text-3xl">{materials.data?.length ?? "—"}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {SECTIONS.map((section) => (
          <Link key={section.href} href={section.href} className="block">
            <Card className="h-full transition hover:shadow-md">
              <CardHeader>
                <CardTitle>{section.title}</CardTitle>
                <CardDescription>{section.text}</CardDescription>
              </CardHeader>
              <CardContent />
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
