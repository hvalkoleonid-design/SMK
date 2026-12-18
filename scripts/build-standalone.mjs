#!/usr/bin/env node
/*
 * Сборка автономной версии LMS: статический сайт в папке standalone/.
 * Ничего не нужно запускать на компьютере пользователя: в браузере работают
 * интерфейс, база данных (IndexedDB) и проверка кода (Python в WebAssembly).
 *
 * Запуск из папки проекта:  node scripts/build-standalone.mjs
 * Сайт в целом разворачивается на любом статическом хостинге (папка standalone/).
 * Если сайт открывается не из корня домена, задайте путь:
 *   NEXT_PUBLIC_BASE_PATH=/lms node scripts/build-standalone.mjs
 */

import { spawnSync } from "node:child_process";
import { existsSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const exportDir = path.join(root, "out");
const targetDir = path.join(root, "standalone");

console.log("Сборка автономной версии (статический сайт)...");
rmSync(exportDir, { recursive: true, force: true });
rmSync(targetDir, { recursive: true, force: true });

const result = spawnSync("npx", ["next", "build"], {
  cwd: root,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, NEXT_PUBLIC_STANDALONE: "1" },
});

if (result.status !== 0) {
  console.error("Сборка не выполнена. Подробности — в выводе выше.");
  process.exit(result.status ?? 1);
}

if (!existsSync(exportDir)) {
  console.error("Папка out/ не создана: проверьте, что сборка выполнена в режиме export.");
  process.exit(1);
}

renameSync(exportDir, targetDir);
console.log(`\nГотово: ${targetDir}`);
console.log("Откройте сайт в браузере после публикации папки standalone/ на статическом хостинге.");
