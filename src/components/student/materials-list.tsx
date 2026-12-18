"use client";

import Link from "next/link";
import { useState } from "react";
import { EmptyState, ErrorAlert, LoadingBlock } from "@/components/common/state";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { MATERIAL_KIND_LABELS, labelOf } from "@/lib/labels";
import { useApi } from "@/lib/use-api";
import type { Material, MaterialKind } from "@/lib/types";
import { cn } from "@/lib/utils";

const FILTERS: { value: MaterialKind | ""; label: string }[] = [
  { value: "", label: "Все" },
  { value: "lecture", label: "Лекции" },
  { value: "video", label: "Видео" },
  { value: "practice", label: "Практика" },
];

/** Материалы, видимые студенту: опубликованные, своей специальности и группы. */
export function MaterialsList() {
  const [kind, setKind] = useState<MaterialKind | "">("");
  const materials = useApi(
    () => api<Material[]>("/student/materials", { query: { kind: kind || null } }),
    [kind],
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <button
            key={filter.label}
            type="button"
            onClick={() => setKind(filter.value)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              kind === filter.value ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
            )}
          >
            {filter.label}
          </button>
        ))}
      </div>

      <ErrorAlert error={materials.error} onRetry={materials.reload} />
      {materials.loading && !materials.data ? <LoadingBlock /> : null}
      {materials.data && materials.data.length === 0 ? <EmptyState text="Материалов пока нет." /> : null}

      <div className="grid gap-4 md:grid-cols-2">
        {materials.data?.map((material) => (
          <Link key={material.id} href={`/student/materials/detail?id=${material.id}`} className="block">
            <Card className="h-full transition hover:-translate-y-0.5 hover:shadow-md">
              <CardHeader>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline">{labelOf(MATERIAL_KIND_LABELS, material.kind)}</Badge>
                  {material.assignment_id ? <Badge variant="success">задание</Badge> : null}
                  {material.has_file ? <Badge variant="info">PDF</Badge> : null}
                </div>
                <CardTitle className="pt-1 text-base">{material.title}</CardTitle>
                {material.description ? <CardDescription>{material.description}</CardDescription> : null}
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
