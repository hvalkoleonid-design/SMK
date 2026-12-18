import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { VERDICT_LABELS, labelOf } from "@/lib/labels";
import type { CheckReport } from "@/lib/types";

function verdictVariant(verdict: string) {
  if (verdict === "accepted") return "success" as const;
  if (verdict === "style_failed" || verdict === "rejected_by_policy") return "warning" as const;
  return "destructive" as const;
}

/** Отчёт автопроверки кода: вердикт, тесты, нарушения стиля и политики. */
export function CheckReportView({ report }: { report: CheckReport }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant={verdictVariant(report.verdict)}>{labelOf(VERDICT_LABELS, report.verdict)}</Badge>
        <span className="text-sm text-slate-700">
          Пройдено тестов: {report.summary.passed} из {report.summary.total}
        </span>
        {report.score_preview !== null ? (
          <span className="text-sm text-slate-500">Предварительный балл: {report.score_preview}</span>
        ) : null}
      </div>

      {!report.policy.ok ? (
        <Alert variant="warning">
          <p className="font-medium">Код не отправлен на выполнение: нарушена политика безопасности</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {report.policy.violations.map((violation, index) => (
              <li key={index}>
                {violation.line ? `Строка ${violation.line}: ` : ""}
                {violation.message}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {report.compile_error ? (
        <Alert variant="destructive">
          <p className="font-medium">Ошибка компиляции</p>
          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs">{report.compile_error}</pre>
        </Alert>
      ) : null}

      {report.tests.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>№</TableHead>
              <TableHead>Результат</TableHead>
              <TableHead>Вход</TableHead>
              <TableHead>Ожидалось</TableHead>
              <TableHead>Получено</TableHead>
              <TableHead>Время, мс</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {report.tests.map((test) => (
              <TableRow key={test.id}>
                <TableCell>
                  {test.position}
                  {test.hidden ? <Badge className="ml-2" variant="outline">скрытый</Badge> : null}
                </TableCell>
                <TableCell>
                  <Badge variant={test.passed ? "success" : "destructive"}>
                    {test.passed ? "Пройден" : labelOf(VERDICT_LABELS, test.verdict)}
                  </Badge>
                  {test.error ? <p className="mt-1 max-w-xs truncate text-xs text-red-700">{test.error}</p> : null}
                </TableCell>
                <TableCell>
                  <code className="font-mono text-xs">{test.input ?? "—"}</code>
                </TableCell>
                <TableCell>
                  <code className="font-mono text-xs">{test.expected ?? "—"}</code>
                </TableCell>
                <TableCell>
                  <code className="font-mono text-xs">{test.actual ?? "—"}</code>
                </TableCell>
                <TableCell>{test.time_ms ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}

      {report.style.length > 0 ? (
        <div>
          <p className="mb-2 text-sm font-medium text-slate-800">Замечания PEP8</p>
          <ul className="space-y-1 text-sm">
            {report.style.map((issue, index) => (
              <li key={index} className="font-mono text-xs text-slate-700">
                строка {issue.line}, {issue.code}: {issue.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
