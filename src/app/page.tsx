import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { StandaloneNote } from "@/components/standalone/standalone-note";
import { IS_STANDALONE } from "@/lib/mode";
import { cn } from "@/lib/utils";

const ROLES = [
  {
    href: "/select?role=teacher",
    title: "Я преподаватель",
    text: "Группы и студенты, лекции и задания, проверка работ, оценки и журнал посещаемости.",
  },
  {
    href: "/select?role=student-09",
    title: "Я студент 09.02.07",
    text: "Материалы, задания и редактор кода с автопроверкой по тестам (Python, C++, JavaScript).",
  },
  {
    href: "/select?role=student-38",
    title: "Я студент 38.02.01",
    text: "Материалы, задания и конструктор бухгалтерских документов с подсветкой ошибок.",
  },
];

export default function HomePage() {
  return (
    <main className="grid min-h-screen place-items-center px-6 py-12">
      <section className="w-full max-w-4xl space-y-10">
        <header className="space-y-3 text-center">
          <p className="text-sm font-medium uppercase tracking-[0.12em] text-slate-500">Колледж СМК</p>
          <h1 className="text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">Платформа обучения</h1>
          <p className="mx-auto max-w-2xl text-base text-slate-600">
            Выберите свою роль. Вход по паролю не нужен: профиль сохраняется в браузере, и его можно сменить в любой момент.
          </p>
        </header>

        {IS_STANDALONE ? <StandaloneNote /> : null}

        <div className="grid gap-4 md:grid-cols-3">
          {ROLES.map((role) => (
            <Link
              key={role.href}
              href={role.href}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="space-y-2">
                <h2 className="text-lg font-semibold text-slate-950">{role.title}</h2>
                <p className="text-sm text-slate-600">{role.text}</p>
              </div>
              <span className={cn(buttonVariants({ variant: "default" }), "mt-6 w-full group-hover:bg-slate-800")}>
                Открыть кабинет
              </span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
