"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { clearProfile, useStoredProfile } from "@/lib/profile";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
}

const ROLE_TITLES: Record<string, string> = {
  "teacher": "Преподаватель",
  "student:09.02.07": "Студент 09.02.07",
  "student:38.02.01": "Студент 38.02.01",
};

function isActive(pathname: string, href: string): boolean {
  if (href === "/teacher" || href === "/student") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ nav, children }: { nav: NavItem[]; children: ReactNode }) {
  const profile = useStoredProfile();
  const pathname = usePathname();
  const router = useRouter();

  const roleKey = profile?.role === "student" ? `student:${profile.specialty}` : "teacher";

  function switchProfile() {
    clearProfile();
    router.push("/");
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="font-semibold tracking-tight text-slate-950">
            LMS колледжа СМК
          </Link>
          <div className="flex min-w-0 items-center gap-3 text-sm">
            {profile ? (
              <div className="hidden min-w-0 text-right sm:block">
                <div className="truncate font-medium text-slate-900">{profile.fullName}</div>
                <div className="truncate text-xs text-slate-500">
                  {ROLE_TITLES[roleKey]}
                  {profile.groupName ? ` · ${profile.groupName}` : ""}
                </div>
              </div>
            ) : null}
            <Button variant="outline" size="sm" onClick={switchProfile}>
              Сменить профиль
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6">
        <aside className="hidden w-60 shrink-0 md:block">
          <nav className="sticky top-24 space-y-1">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "block rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  isActive(pathname, item.href) ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1">
          <nav className="mb-4 flex gap-2 overflow-x-auto md:hidden">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium",
                  isActive(pathname, item.href) ? "bg-slate-900 text-white" : "bg-white text-slate-700 border border-slate-200",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          {children}
        </main>
      </div>
    </div>
  );
}
