"use client";

import { useSearchParams } from "next/navigation";

/**
 * Страницы детализации получают идентификатор из строки запроса (?id=5), а не из сегмента пути.
 * Так сайт собирается как статический (без заранее известного списка адресов).
 */
export function useNumericParam(name: string): number {
  const raw = useSearchParams().get(name);
  return raw === null ? Number.NaN : Number(raw);
}

/** Выбрасывает понятную ошибку, если идентификатора нет в адресе. */
export function requireId(id: number): number {
  if (!Number.isFinite(id)) throw new Error("В адресе страницы не указан идентификатор");
  return id;
}
