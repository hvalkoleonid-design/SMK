import type { DB } from "@/lib/local/model";

/**
 * Хранилище автономного режима: IndexedDB браузера.
 * Данные остаются в этом браузере между открытиями страницы. Без IndexedDB (тесты в Node)
 * используется память процесса.
 */

const DB_NAME = "lms-standalone";
const STORE = "kv";
const DB_KEY = "db";

const memory = new Map<string, unknown>();
let openPromise: Promise<IDBDatabase> | null = null;

const hasIndexedDb = (): boolean => typeof indexedDB !== "undefined";

function openDatabase(): Promise<IDBDatabase> {
  if (!openPromise) {
    openPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return openPromise;
}

async function kvGet<T>(key: string): Promise<T | undefined> {
  if (!hasIndexedDb()) return memory.get(key) as T | undefined;
  const database = await openDatabase();
  return new Promise<T | undefined>((resolve, reject) => {
    const request = database.transaction(STORE, "readonly").objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function kvSet(key: string, value: unknown): Promise<void> {
  if (!hasIndexedDb()) {
    memory.set(key, value);
    return;
  }
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

async function kvDelete(key: string): Promise<void> {
  if (!hasIndexedDb()) {
    memory.delete(key);
    return;
  }
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).delete(key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export const loadDb = (): Promise<DB | undefined> => kvGet<DB>(DB_KEY);
export const saveDb = (db: DB): Promise<void> => kvSet(DB_KEY, db);

/** Файлы (PDF) хранятся отдельными записями, чтобы не перезаписывать всю базу при каждом изменении. */
export const saveFile = (key: string, blob: Blob): Promise<void> => kvSet(`file:${key}`, blob);
export const loadFile = (key: string): Promise<Blob | undefined> => kvGet<Blob>(`file:${key}`);
export const removeFile = (key: string): Promise<void> => kvDelete(`file:${key}`);

/** Полная очистка данных автономной версии (демо-данные появятся снова). */
export async function resetStore(): Promise<void> {
  memory.clear();
  if (!hasIndexedDb()) return;
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).clear();
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}
