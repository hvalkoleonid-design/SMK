/**
 * Браузерный «бэкенд» автономной версии: тот же набор маршрутов, что у FastAPI (/api/v1).
 * Фронтенд вызывает его через src/lib/api.ts, когда сборка сделана с NEXT_PUBLIC_STANDALONE=1.
 */

import {
  asObject,
  fail,
  find,
  groupsList,
  ok,
  orFail,
  parseQuery,
  route,
  textOf,
  userRead,
  DOC_TYPES,
  LANGUAGES,
  type Ctx,
  type Method,
  type Out,
  type Auth,
  type RouteDef,
} from "@/lib/local/common";
import { seedDb } from "@/lib/local/seed";
import { loadDb, resetStore, saveDb } from "@/lib/local/store";
import type { DB, UserRow } from "@/lib/local/model";
import { teacherRoutes } from "@/lib/local/teacher";
import { studentRoutes } from "@/lib/local/student";
import { RUN_TIME_LIMIT_MS, runSingle } from "@/lib/local/runner";
import { TEMPLATE_LIST, TEMPLATES } from "@/lib/local/templates";
import { validateDocument } from "@/lib/local/validation";

export interface LocalRequest {
  method: Method;
  path: string;
  search: string;
  body?: unknown;
  form: FormData | null;
  profileId: number | null;
}

const publicRoutes: RouteDef[] = [
  route("GET", "/profiles", "none", ({ db, query }) => {
    let list = [...db.users];
    if (query.role) list = list.filter((user) => user.role === query.role);
    if (query.specialty) list = list.filter((user) => user.specialty_code === query.specialty);
    if (query.group_id) list = list.filter((user) => user.group_id === Number(query.group_id));
    // Сначала преподаватели, затем студенты; внутри — по алфавиту.
    list.sort((a, b) =>
      a.role === b.role ? a.full_name.localeCompare(b.full_name, "ru") : a.role === "teacher" ? -1 : 1,
    );
    return ok(list.map((user) => userRead(db, user)));
  }),
  route("GET", "/profiles/:id", "none", ({ db, id }) =>
    ok(userRead(db, orFail(find(db.users, id), "Профиль", id))),
  ),
  route("GET", "/groups", "none", ({ db, query }) => ok(groupsList(db, query.specialty))),
];

const documentRoutes: RouteDef[] = [
  route("GET", "/documents/templates", "student-38", () => ok(TEMPLATE_LIST)),
  route("GET", "/documents/templates/:type", "student-38", ({ params }) => {
    const template = TEMPLATES[params[0]];
    if (!template) fail(404, "NOT_FOUND", `Шаблон не найден: ${params[0]}`);
    return ok(template);
  }),
  route("POST", "/documents/validate", "student-38", ({ body }) => {
    const docType = textOf(body.doc_type) ?? "";
    if (!DOC_TYPES.includes(docType)) fail(422, "VALIDATION_ERROR", "Неизвестный тип документа");
    return ok(validateDocument(docType, body.data));
  }),
];

const executionRoutes: RouteDef[] = [
  route("POST", "/execution/run", "student-09", async ({ body }: Ctx): Promise<Out> => {
    const language = textOf(body.language) ?? "";
    const source = textOf(body.source_code) ?? "";
    const stdin = textOf(body.stdin) ?? "";
    if (!LANGUAGES.includes(language)) fail(422, "VALIDATION_ERROR", "Неизвестный язык программирования");
    if (!source.trim()) fail(422, "VALIDATION_ERROR", "Введите код программы");
    return ok(await runSingle(language, source, stdin, RUN_TIME_LIMIT_MS));
  }),
];

interface CompiledRoute extends RouteDef {
  pattern: RegExp;
}

/** «/teacher/groups/:id» → регулярное выражение. :id — число, остальные параметры — любой фрагмент пути. */
function compile(definition: RouteDef): CompiledRoute {
  const source = definition.path
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/:id\b/g, "(\\d+)")
    .replace(/:[a-z_]+/g, "([^/]+)");
  return { ...definition, pattern: new RegExp(`^${source}$`) };
}

const ROUTES: CompiledRoute[] = [
  ...publicRoutes,
  ...teacherRoutes,
  ...studentRoutes,
  ...documentRoutes,
  ...executionRoutes,
].map(compile);

let databasePromise: Promise<DB> | null = null;

/** База загружается из IndexedDB; при первом запуске создаются демо-данные. */
function currentDb(): Promise<DB> {
  if (!databasePromise) {
    databasePromise = loadDb()
      .then(async (stored) => {
        if (stored) return stored;
        const seeded = seedDb();
        await saveDb(seeded);
        return seeded;
      })
      .catch((error: unknown) => {
        databasePromise = null;
        throw error;
      });
  }
  return databasePromise;
}

/** Полный сброс автономной версии: демо-данные создадутся заново при следующем открытии. */
export async function resetLocalData(): Promise<void> {
  databasePromise = null;
  await resetStore();
}

function resolveProfile(db: DB, auth: Auth, profileId: number | null): UserRow | null {
  if (auth === "none") return null;
  if (profileId === null) fail(401, "PROFILE_REQUIRED", "Выберите профиль: передайте заголовок X-Profile-Id");
  const profile = db.users.find((user) => user.id === profileId);
  if (!profile) fail(401, "PROFILE_NOT_FOUND", "Профиль не найден");

  if (auth === "teacher") {
    if (profile.role !== "teacher") fail(403, "FORBIDDEN_ROLE", "Раздел доступен только преподавателю");
    return profile;
  }
  if (profile.role !== "student") fail(403, "FORBIDDEN_ROLE", "Раздел доступен только студентам");
  if (auth === "student-09" && profile.specialty_code !== "09.02.07") {
    fail(403, "FORBIDDEN_SPECIALTY", "Раздел доступен только студентам 09.02.07");
  }
  if (auth === "student-38" && profile.specialty_code !== "38.02.01") {
    fail(403, "FORBIDDEN_SPECIALTY", "Раздел доступен только студентам 38.02.01");
  }
  return profile;
}

/** Точка входа: обрабатывает один запрос так же, как backend обработал бы его по HTTP. */
export async function localRequest(request: LocalRequest): Promise<Out> {
  const db = await currentDb();

  for (const definition of ROUTES) {
    if (definition.method !== request.method) continue;
    const match = definition.pattern.exec(request.path);
    if (!match) continue;

    const params = match.slice(1);
    const ctx: Ctx = {
      db,
      id: Number(params[0]),
      params,
      query: parseQuery(request.search),
      body: asObject(request.body),
      form: request.form,
      profile: resolveProfile(db, definition.auth, request.profileId),
    };

    try {
      return await definition.handler(ctx);
    } finally {
      // Любой запрос, кроме чтения, сохраняет базу — даже если обработчик завершился ошибкой
      // (как commit в backend, например при отправке документа с ошибками).
      if (request.method !== "GET") await saveDb(db);
    }
  }

  fail(404, "NOT_FOUND", `Маршрут не найден: ${request.method} ${request.path}`);
}
