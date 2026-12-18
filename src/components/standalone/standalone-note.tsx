"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Пометка на главной автономной версии: данные хранятся в этом браузере, сброс возвращает демо-набор. */
export function StandaloneNote() {
  const [busy, setBusy] = useState(false);

  async function reset() {
    if (!window.confirm("Удалить все данные в этом браузере и вернуть демо-набор?")) return;
    setBusy(true);
    const { resetLocalData } = await import("@/lib/local/routes");
    await resetLocalData();
    window.location.reload();
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-center text-sm text-slate-600">
      <p>
        <span className="font-medium text-slate-900">Работает без установки.</span> Данные и проверка кода выполняются в
        этом браузере. Результаты сохраняются только здесь.
      </p>
      <Button variant="ghost" size="sm" className="mt-2" disabled={busy} onClick={() => void reset()}>
        Сбросить демо-данные
      </Button>
    </div>
  );
}
