"use client";

import Link from "next/link";
import { PageHeader } from "@/components/common/page-header";
import { EmptyState, ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { Group } from "@/lib/types";

export default function JournalIndexPage() {
  const groups = useApi(() => api<Group[]>("/teacher/groups"), []);

  return (
    <>
      <PageHeader title="Журнал" description="Выберите группу, чтобы увидеть оценки, посещаемость и занятия." />
      <ErrorAlert error={groups.error} onRetry={groups.reload} />
      {groups.loading ? <LoadingBlock /> : null}
      {groups.data && groups.data.length === 0 ? <EmptyState text="Сначала создайте группу на странице «Группы и студенты»." /> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {groups.data?.map((group) => (
          <Link key={group.id} href={`/teacher/journal/detail?groupId=${group.id}`} className="block">
            <Card className="h-full transition hover:shadow-md">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">{group.name}</CardTitle>
                  <Badge variant="outline">{group.specialty_code}</Badge>
                </div>
                <CardDescription>
                  Курс {group.course} · студентов: {group.students_count}
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
