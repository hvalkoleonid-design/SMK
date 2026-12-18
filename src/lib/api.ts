import { ApiError } from "@/lib/errors";
import { IS_STANDALONE } from "@/lib/mode";
import { readProfile } from "@/lib/profile";

export { ApiError } from "@/lib/errors";

const BASE = "/api/v1";

type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  form?: FormData;
  query?: Record<string, QueryValue>;
}

function buildQuery(query?: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  return params.toString();
}

function currentProfileId(): number | null {
  return readProfile()?.profileId ?? null;
}

function profileHeaders(): Record<string, string> {
  const id = currentProfileId();
  return id === null ? {} : { "X-Profile-Id": String(id) };
}

async function toApiError(response: Response): Promise<ApiError> {
  const payload = (await response.json().catch(() => null)) as {
    detail?: unknown;
    code?: unknown;
    details?: unknown;
    errors?: unknown;
  } | null;
  const message = typeof payload?.detail === "string" ? payload.detail : `Ошибка ${response.status}`;
  const code = typeof payload?.code === "string" ? payload.code : "HTTP_ERROR";
  return new ApiError(response.status, code, message, payload?.details ?? payload?.errors);
}

/** В автономной версии запросы обрабатывает браузерный backend (загружается только в этом режиме). */
async function localRequest(path: string, options: RequestOptions) {
  const { localRequest: dispatch } = await import("@/lib/local/routes");
  return dispatch({
    method: options.method ?? "GET",
    path,
    search: buildQuery(options.query),
    body: options.body,
    form: options.form ?? null,
    profileId: currentProfileId(),
  });
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Запрос к API. Профиль добавляется автоматически (заголовок X-Profile-Id). */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (IS_STANDALONE) {
    const result = await localRequest(path, options);
    return result.data as T;
  }

  const headers: Record<string, string> = { ...profileHeaders() };
  const init: RequestInit = { method: options.method ?? "GET", headers, cache: "no-store" };

  if (options.form) {
    init.body = options.form; // multipart: Content-Type браузер выставит сам
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }

  const qs = buildQuery(options.query);
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}${qs ? `?${qs}` : ""}`, init);
  } catch {
    throw new ApiError(0, "NETWORK", "Сервер недоступен. Проверьте, что запущен backend (порт 8000)");
  }
  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Скачивание файла (PDF, CSV) с учётом профиля. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  if (IS_STANDALONE) {
    const result = await localRequest(path, { method: "GET" });
    if (!result.blob) throw new ApiError(404, "NOT_FOUND", "Файл не найден");
    saveBlob(result.blob, result.filename ?? fallbackName);
    return;
  }

  const response = await fetch(`${BASE}${path}`, { headers: profileHeaders(), cache: "no-store" });
  if (!response.ok) throw await toApiError(response);

  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/.exec(disposition);
  saveBlob(await response.blob(), match?.[1] ?? fallbackName);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Неизвестная ошибка";
}
