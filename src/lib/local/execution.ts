import { ApiError } from "@/lib/errors";
import { BASE_PATH } from "@/lib/mode";

/**
 * Клиент песочницы. Код выполняется в Web Worker (public/sandbox-worker.js):
 * отдельный поток не блокирует страницу, а при превышении лимита времени поток останавливается целиком.
 */

export interface StyleIssue {
  line: number;
  col: number;
  code: string;
  message: string;
}

export interface ExecRequest {
  language: "python" | "javascript";
  source: string;
  stdin: string;
  timeMs: number;
  style?: boolean;
}

export interface ExecResult {
  stdout: string;
  stderr: string;
  /** RE — ошибка выполнения, TO — превышено время, null — выполнено. */
  status: "RE" | "TO" | null;
  code: number | null;
  wallTimeMs: number;
  style: StyleIssue[];
}

type WorkerReply =
  | { type: "started"; id: number }
  | {
      type: "result";
      id: number;
      stdout: string;
      stderr: string;
      status: "RE" | null;
      code: number | null;
      wallTimeMs: number;
      style?: StyleIssue[];
    }
  | { type: "error"; id: number; message: string };

/** Первый запуск Python загружает интерпретатор (несколько мегабайт), на это отводится больше времени. */
const LOAD_LIMIT_MS = 120_000;

let worker: Worker | null = null;
let requestCounter = 0;
let queue: Promise<unknown> = Promise.resolve();

function unavailable(message: string): ApiError {
  return new ApiError(503, "EXECUTION_UNAVAILABLE", message);
}

function stopWorker(): void {
  worker?.terminate();
  worker = null;
}

/** Запуски выполняются по очереди: один поток — один запуск за раз. */
export function execute(request: ExecRequest): Promise<ExecResult> {
  if (typeof Worker === "undefined") {
    return Promise.reject(unavailable("Браузер не поддерживает фоновые потоки (Web Worker)"));
  }
  const run = queue.then(() => runOnWorker(request));
  queue = run.catch(() => undefined);
  return run;
}

function runOnWorker(request: ExecRequest): Promise<ExecResult> {
  return new Promise<ExecResult>((resolve, reject) => {
    const current = worker ?? new Worker(`${BASE_PATH}/sandbox-worker.js`);
    worker = current;
    const id = ++requestCounter;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      clearTimeout(timer);
      current.removeEventListener("message", onMessage);
      current.removeEventListener("error", onError);
    };

    const onMessage = (event: MessageEvent<WorkerReply>) => {
      const reply = event.data;
      if (reply.id !== id) return;

      if (reply.type === "started") {
        // Лимит времени отсчитывается с момента, когда код начал выполняться (после загрузки интерпретатора).
        clearTimeout(timer);
        timer = setTimeout(() => {
          cleanup();
          stopWorker();
          resolve({ stdout: "", stderr: "", status: "TO", code: null, wallTimeMs: request.timeMs, style: [] });
        }, request.timeMs);
        return;
      }

      cleanup();
      if (reply.type === "error") {
        reject(unavailable(reply.message));
        return;
      }
      resolve({
        stdout: reply.stdout,
        stderr: reply.stderr,
        status: reply.status,
        code: reply.code,
        wallTimeMs: reply.wallTimeMs,
        style: reply.style ?? [],
      });
    };

    const onError = (event: ErrorEvent) => {
      cleanup();
      stopWorker();
      reject(unavailable(`Песочница недоступна: ${event.message || "ошибка загрузки"}`));
    };

    timer = setTimeout(() => {
      cleanup();
      stopWorker();
      reject(unavailable("Не удалось загрузить интерпретатор Python. Проверьте подключение к интернету"));
    }, LOAD_LIMIT_MS);

    current.addEventListener("message", onMessage);
    current.addEventListener("error", onError);
    current.postMessage({
      id,
      language: request.language,
      source: request.source,
      stdin: request.stdin,
      style: request.style === true,
    });
  });
}
