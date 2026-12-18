import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function LoadingBlock({ text = "Загрузка…" }: { text?: string }) {
  return <div className="py-10 text-center text-sm text-slate-500">{text}</div>;
}

export function ErrorAlert({ error, onRetry }: { error: string | null | undefined; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <Alert variant="destructive" className="mb-4 flex items-center justify-between gap-4">
      <span>{error}</span>
      {onRetry ? (
        <Button size="sm" variant="outline" onClick={onRetry}>
          Повторить
        </Button>
      ) : null}
    </Alert>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center text-sm text-slate-500">
      {text}
    </div>
  );
}
