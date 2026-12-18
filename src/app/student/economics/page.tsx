"use client";

import { PageHeader } from "@/components/common/page-header";
import { RoleGate } from "@/components/common/role-gate";
import { MaterialsList } from "@/components/student/materials-list";

export default function StudentEconomicsPage() {
  return (
    <RoleGate role="student" specialty="38.02.01">
      <PageHeader
        title="Материалы и задания"
        description="Лекции, видео и практика по бухгалтерскому учёту. Документы составляются в конструкторе: он подсвечивает ошибки по правилам проверки."
      />
      <MaterialsList />
    </RoleGate>
  );
}
