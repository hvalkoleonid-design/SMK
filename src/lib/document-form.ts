import type { DocTemplate, TemplateField } from "@/lib/types";

/** Данные документа. Ключи: «lines.1110» → вложенный объект, «items[0].net» → массив строк. */
export type DocData = Record<string, unknown>;

const TOKEN = /([^.[\]]+)|\[(\d+)\]/g;

function tokenize(path: string): (string | number)[] {
  const tokens: (string | number)[] = [];
  for (const match of path.matchAll(TOKEN)) {
    tokens.push(match[2] !== undefined ? Number(match[2]) : (match[1] ?? ""));
  }
  return tokens;
}

export function getByPath(data: unknown, path: string): unknown {
  let current: unknown = data;
  for (const token of tokenize(path)) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string | number, unknown>)[token];
  }
  return current;
}

/** Неизменяемое обновление значения по пути: создаёт недостающие объекты и массивы. */
export function setByPath(data: DocData, path: string, value: unknown): DocData {
  const tokens = tokenize(path);
  const root = structuredClone(data) as Record<string | number, unknown>;
  let node: Record<string | number, unknown> = root;
  for (let index = 0; index < tokens.length - 1; index++) {
    const token = tokens[index];
    const next = tokens[index + 1];
    const current = node[token];
    if (current === null || typeof current !== "object") {
      node[token] = typeof next === "number" ? [] : {};
    }
    node = node[token] as Record<string | number, unknown>;
  }
  node[tokens[tokens.length - 1]] = value;
  return root as DocData;
}

export function emptyRow(field: TemplateField): DocData {
  return Object.fromEntries(field.columns.map((column) => [column.key, ""]));
}

/** Стартовые данные документа: обязательные таблицы получают одну пустую строку. */
export function buildInitialData(template: DocTemplate): DocData {
  const data: DocData = {};
  for (const section of template.sections) {
    for (const field of section.fields) {
      if (field.type === "table" && field.required) data[field.key] = [emptyRow(field)];
    }
  }
  return data;
}
