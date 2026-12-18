"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorAlert, LoadingBlock } from "@/components/common/state";
import { api, errorMessage } from "@/lib/api";
import { ATTENDANCE_LABELS, formatDate } from "@/lib/labels";
import { useApi } from "@/lib/use-api";
import type { AttendanceRow, AttendanceSheet, AttendanceStatus } from "@/lib/types";

const STATUSES = Object.keys(ATTENDANCE_LABELS) as AttendanceStatus[];

/** Загружает ведомость занятия и передаёт её в форму, которая хранит черновик отметок. */
export function AttendancePanel({ lessonId, onSaved }: { lessonId: number; onSaved: () => void }) {
  const sheet = useApi(() => api<AttendanceSheet>(`/teacher/lessons/${lessonId}/attendance`), [lessonId]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Посещаемость занятия</CardTitle>
        {sheet.data ? (
          <CardDescription>
            {formatDate(sheet.data.lesson.lesson_date)}
            {sheet.data.lesson.topic ? ` · ${sheet.data.lesson.topic}` : ""}
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent>
        <ErrorAlert error={sheet.error} onRetry={sheet.reload} />
        {sheet.loading ? <LoadingBlock /> : null}
        {sheet.data ? (
          <AttendanceForm key={`${lessonId}-${sheet.data.rows.length}`} rows={sheet.data.rows} lessonId={lessonId} onSaved={() => { sheet.reload(); onSaved(); }} />
        ) : null}
      </CardContent>
    </Card>
  );
}

function AttendanceForm({ rows, lessonId, onSaved }: { rows: AttendanceRow[]; lessonId: number; onSaved: () => void }) {
  const [draft, setDraft] = useState<Record<number, AttendanceStatus | "">>(() =>
    Object.fromEntries(rows.map((row) => [row.student_id, row.status ?? ""])),
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(false);
    const items = Object.entries(draft)
      .filter(([, status]) => status !== "")
      .map(([studentId, status]) => ({ student_id: Number(studentId), status }));
    try {
      await api(`/teacher/lessons/${lessonId}/attendance`, { method: "PUT", body: { items } });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (rows.length === 0) {
    return <Alert variant="warning">В группе нет студентов.</Alert>;
  }

  return (
    <div className="space-y-4">
      {error ? <Alert variant="destructive">{error}</Alert> : null}
      {saved ? <Alert variant="success">Посещаемость сохранена</Alert> : null}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Студент</TableHead>
            <TableHead>Статус</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.student_id}>
              <TableCell className="font-medium">{row.full_name}</TableCell>
              <TableCell>
                <Select
                  aria-label={`Посещаемость: ${row.full_name}`}
                  className="h-8 w-56 text-xs"
                  value={draft[row.student_id] ?? ""}
                  onChange={(e) =>
                    setDraft((current) => ({ ...current, [row.student_id]: e.target.value as AttendanceStatus | "" }))
                  }
                >
                  <option value="">не отмечено</option>
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {ATTENDANCE_LABELS[status]}
                    </option>
                  ))}
                </Select>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex justify-end">
        <Button onClick={() => void save()} disabled={busy}>
          {busy ? "Сохранение…" : "Сохранить посещаемость"}
        </Button>
      </div>
    </div>
  );
}
