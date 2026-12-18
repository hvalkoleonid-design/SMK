"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { LoadingBlock, ErrorAlert } from "@/components/common/state";
import { api, errorMessage } from "@/lib/api";
import { writeProfile, type Specialty, type StoredProfile } from "@/lib/profile";
import { useApi } from "@/lib/use-api";
import type { Group, Profile } from "@/lib/types";

const STUDENT_ROLES: Record<string, { specialty: Specialty; title: string; cabinet: string }> = {
  "student-09": { specialty: "09.02.07", title: "Студент 09.02.07", cabinet: "/student/cs" },
  "student-38": { specialty: "38.02.01", title: "Студент 38.02.01", cabinet: "/student/economics" },
};

function TeacherPicker() {
  const router = useRouter();
  const teachers = useApi(() => api<Profile[]>("/profiles", { query: { role: "teacher" } }), []);

  function choose(profile: Profile) {
    writeProfile({
      role: "teacher",
      profileId: profile.id,
      fullName: profile.full_name,
      specialty: null,
      groupId: null,
      groupName: null,
    } satisfies StoredProfile);
    router.push("/teacher");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Кто вы?</CardTitle>
        <CardDescription>Выберите свой профиль преподавателя.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <ErrorAlert error={teachers.error} onRetry={teachers.reload} />
        {teachers.loading ? <LoadingBlock /> : null}
        {teachers.data?.map((teacher) => (
          <Button key={teacher.id} variant="outline" className="w-full justify-start" onClick={() => choose(teacher)}>
            {teacher.full_name}
          </Button>
        ))}
        {teachers.data && teachers.data.length === 0 ? (
          <Alert variant="warning">Преподаватели не найдены. Проверьте, что backend запущен и выполнен seed.</Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}

function StudentPicker({ specialty, cabinet }: { specialty: Specialty; cabinet: string }) {
  const router = useRouter();
  const [groupId, setGroupId] = useState<number | null>(null);
  const groups = useApi(() => api<Group[]>("/groups", { query: { specialty } }), [specialty]);
  const students = useApi(
    async () =>
      groupId === null ? [] : api<Profile[]>("/profiles", { query: { role: "student", group_id: groupId } }),
    [groupId],
  );

  function choose(profile: Profile) {
    writeProfile({
      role: "student",
      profileId: profile.id,
      fullName: profile.full_name,
      specialty,
      groupId: profile.group_id,
      groupName: profile.group_name,
    } satisfies StoredProfile);
    router.push(cabinet);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Найдите себя в списке</CardTitle>
        <CardDescription>Сначала выберите группу, затем свою фамилию.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ErrorAlert error={groups.error} onRetry={groups.reload} />
        <Select
          aria-label="Группа"
          value={groupId ?? ""}
          onChange={(event) => setGroupId(event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">Выберите группу…</option>
          {groups.data?.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name} (курс {group.course})
            </option>
          ))}
        </Select>

        {groupId !== null && students.loading ? <LoadingBlock /> : null}
        <ErrorAlert error={students.error} onRetry={students.reload} />
        <div className="grid gap-2 sm:grid-cols-2">
          {students.data?.map((student) => (
            <Button key={student.id} variant="outline" className="justify-start" onClick={() => choose(student)}>
              {student.full_name}
            </Button>
          ))}
        </div>
        {groupId !== null && students.data && students.data.length === 0 && !students.loading ? (
          <Alert variant="warning">В этой группе нет студентов.</Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}

function SelectContent() {
  const role = useSearchParams().get("role") ?? "";

  let content: ReactNode;
  if (role === "teacher") {
    content = <TeacherPicker />;
  } else if (role in STUDENT_ROLES) {
    const config = STUDENT_ROLES[role];
    content = <StudentPicker specialty={config.specialty} cabinet={config.cabinet} />;
  } else {
    content = (
      <Alert variant="destructive">
        Неизвестная роль. <Link className="underline" href="/">Вернуться на главную</Link>
      </Alert>
    );
  }

  return (
    <>
      <div className="mb-8 flex items-center justify-between">
        <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          ← На главную
        </Link>
        <span className="text-sm text-slate-500">
          {role === "teacher" ? "Преподаватель" : STUDENT_ROLES[role]?.title ?? ""}
        </span>
      </div>
      {content}
    </>
  );
}

export default function SelectProfilePage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-12">
      <Suspense fallback={<LoadingBlock />}>
        <SelectContent />
      </Suspense>
    </main>
  );
}
