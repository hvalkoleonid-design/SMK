"use client";

import type { ReactNode } from "react";
import { AppShell, type NavItem } from "@/components/layout/app-shell";
import { RoleGate } from "@/components/common/role-gate";
import { useStoredProfile } from "@/lib/profile";

function StudentFrame({ children }: { children: ReactNode }) {
  const profile = useStoredProfile();
  const isEconomics = profile?.specialty === "38.02.01";
  const nav: NavItem[] = isEconomics
    ? [
        { href: "/student/economics", label: "Материалы и задания" },
        { href: "/student/documents", label: "Конструктор документов" },
        { href: "/student/journal", label: "Оценки и посещаемость" },
      ]
    : [
        { href: "/student/cs", label: "Материалы и задания" },
        { href: "/student/journal", label: "Оценки и посещаемость" },
      ];
  return <AppShell nav={nav}>{children}</AppShell>;
}

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate role="student">
      <StudentFrame>{children}</StudentFrame>
    </RoleGate>
  );
}
