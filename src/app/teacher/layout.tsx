"use client";

import type { ReactNode } from "react";
import { AppShell, type NavItem } from "@/components/layout/app-shell";
import { RoleGate } from "@/components/common/role-gate";

const NAV: NavItem[] = [
  { href: "/teacher", label: "Главная" },
  { href: "/teacher/groups", label: "Группы и студенты" },
  { href: "/teacher/materials", label: "Материалы и задания" },
  { href: "/teacher/journal", label: "Журнал" },
];

export default function TeacherLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="teacher">
      <AppShell nav={NAV}>{children}</AppShell>
    </RoleGate>
  );
}
