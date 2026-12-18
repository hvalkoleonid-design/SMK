"use client";

import { PageHeader } from "@/components/common/page-header";
import { RoleGate } from "@/components/common/role-gate";
import { MaterialsList } from "@/components/student/materials-list";

export default function StudentCsPage() {
  return (
    <RoleGate role="student" specialty="09.02.07">
      <PageHeader
        title="Материалы и задания"
        description="Лекции, видео и практика по программированию. Задания проверяются автоматически: запустите код, проверьте его по тестам и отправьте решение."
      />
      <MaterialsList />
    </RoleGate>
  );
}
