"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useIsHydrated, useStoredProfile, type Specialty } from "@/lib/profile";

interface RoleGateProps {
  role: "teacher" | "student";
  specialty?: Specialty;
  children: ReactNode;
}

/**
 * Пускает в раздел только выбранную роль (и специальность студента).
 * Это разделение интерфейса, а не защита: профиль выбирается без пароля.
 */
export function RoleGate({ role, specialty, children }: RoleGateProps) {
  const hydrated = useIsHydrated();
  const profile = useStoredProfile();
  const router = useRouter();
  const allowed = !!profile && profile.role === role && (!specialty || profile.specialty === specialty);

  useEffect(() => {
    if (hydrated && !allowed) router.replace("/");
  }, [hydrated, allowed, router]);

  if (!hydrated || !allowed) {
    return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Загрузка…</div>;
  }
  return <>{children}</>;
}
