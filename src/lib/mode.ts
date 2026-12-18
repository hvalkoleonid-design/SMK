/**
 * Режим сборки.
 * - Серверная версия (по умолчанию): фронтенд обращается к FastAPI через /api/v1 и PostgreSQL.
 * - Автономная версия (NEXT_PUBLIC_STANDALONE=1): весь backend работает в браузере.
 *   Данные хранятся в IndexedDB, код студентов выполняется в Web Worker (Python — через Pyodide).
 */
export const IS_STANDALONE = process.env.NEXT_PUBLIC_STANDALONE === "1";

/** Путь, по которому открыт сайт, если он не в корне домена (например, /lms). Пусто по умолчанию. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
