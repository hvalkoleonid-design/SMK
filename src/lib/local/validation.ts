/**
 * Правила проверки бухгалтерских документов 38.02.01 (повтор backend/app/services/validation).
 * Суммы хранятся в копейках (целые числа): никаких ошибок округления с плавающей точкой.
 */

import { todayIso } from "@/lib/local/common";
import { BALANCE_LINES } from "@/lib/local/templates";

export interface Issue {
  field: string;
  code: string;
  severity: "error" | "warning";
  message: string;
}

/** Допуск на округление: одна копейка, как в backend (TOLERANCE = 0.01). */
const TOLERANCE_CENTS = 1;
const VAT_RATES = [20, 10, 0];

export const fmt = (cents: number): string => (cents / 100).toFixed(2);
export const moneyEq = (a: number, b: number): boolean => Math.abs(a - b) <= TOLERANCE_CENTS;

/** Строка или число → копейки. Запятая и пробелы допускаются, третий знак округляется. */
export function parseCents(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? Math.round(raw * 100) : null;
  if (typeof raw !== "string") return null;
  const normalized = raw.replace(/\s/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const negative = normalized.startsWith("-");
  const [integerPart, fraction = ""] = normalized.replace("-", "").split(".");
  const cents = Number(integerPart) * 100 + Number((fraction + "00").slice(0, 2));
  const rounded = cents + (fraction.length > 2 && Number(fraction[2]) >= 5 ? 1 : 0);
  return negative ? -rounded : rounded;
}

export function innIsValid(inn: string): boolean {
  if (!/^\d+$/.test(inn)) return false;
  const digits = [...inn].map(Number);
  if (inn.length === 10) {
    const control = (digits.slice(0, 9).reduce((sum, d, i) => sum + d * [2, 4, 10, 3, 5, 9, 4, 6, 8][i], 0) % 11) % 10;
    return control === digits[9];
  }
  if (inn.length === 12) {
    const control11 =
      (digits.slice(0, 10).reduce((sum, d, i) => sum + d * [7, 2, 4, 10, 3, 5, 9, 4, 6, 8][i], 0) % 11) % 10;
    const control12 =
      (digits.slice(0, 11).reduce((sum, d, i) => sum + d * [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8][i], 0) % 11) % 10;
    return control11 === digits[10] && control12 === digits[11];
  }
  return false;
}

// ---- Сумма прописью (для платёжного поручения) -------------------------------

const ONES_MASCULINE = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять",
  "десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать", "шестнадцать",
  "семнадцать", "восемнадцать", "девятнадцать"];
const ONES_FEMININE = ["", "одна", "две", ...ONES_MASCULINE.slice(3)];
const TENS = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"];
const HUNDREDS = ["", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот"];
const THOUSAND_GROUPS: [string, string, string, boolean][] = [
  ["тысяча", "тысячи", "тысяч", true],
  ["миллион", "миллиона", "миллионов", false],
  ["миллиард", "миллиарда", "миллиардов", false],
];

function plural(value: number, forms: [string, string, string]): string {
  const lastTwo = Math.abs(value) % 100;
  if (lastTwo >= 11 && lastTwo <= 19) return forms[2];
  const last = lastTwo % 10;
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

function triadWords(value: number, feminine: boolean): string[] {
  const ones = feminine ? ONES_FEMININE : ONES_MASCULINE;
  const words: string[] = [];
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  if (hundreds) words.push(HUNDREDS[hundreds]);
  if (rest >= 20) {
    words.push(TENS[Math.floor(rest / 10)]);
    if (rest % 10) words.push(ones[rest % 10]);
  } else if (rest > 0) {
    words.push(ones[rest]);
  }
  return words;
}

/** Целое число прописью по-русски (до миллиардов). */
export function numberToWordsRu(value: number): string {
  if (value === 0) return "ноль";
  const chunks: number[] = [];
  let remaining = value;
  while (remaining > 0) {
    chunks.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }
  const words: string[] = [];
  for (let index = chunks.length - 1; index >= 0; index--) {
    const chunk = chunks[index];
    if (chunk === 0) continue;
    if (index === 0) {
      words.push(...triadWords(chunk, false));
    } else {
      const [one, few, many, feminine] = THOUSAND_GROUPS[index - 1] ?? ["", "", "", false];
      words.push(...triadWords(chunk, feminine), plural(chunk, [one, few, many]));
    }
  }
  return words.join(" ");
}

/** Сумма в копейках → «сто двадцать три рубля 45 копеек». */
export function amountToWordsRub(cents: number): string {
  const rubles = Math.floor(cents / 100);
  const kopecks = cents % 100;
  return `${numberToWordsRu(rubles)} ${plural(rubles, ["рубль", "рубля", "рублей"])} ${String(kopecks).padStart(2, "0")} ${plural(kopecks, ["копейка", "копейки", "копеек"])}`;
}

export function normalizeWords(text: string): string {
  return text
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}_\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

// ---- Проверщик ----------------------------------------------------------------

export class Checker {
  readonly issues: Issue[] = [];

  constructor(
    readonly data: Record<string, unknown>,
    readonly today: string,
  ) {}

  add(code: string, field: string, message: string, severity: "error" | "warning" = "error"): void {
    this.issues.push({ field, code, severity, message });
  }

  value(path: string): unknown {
    let current: unknown = this.data;
    for (const match of path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
      const [, key, index] = match;
      if (index !== undefined) {
        if (!Array.isArray(current) || Number(index) >= current.length) return undefined;
        current = current[Number(index)];
      } else {
        if (current === null || typeof current !== "object" || Array.isArray(current)) return undefined;
        current = (current as Record<string, unknown>)[key];
      }
    }
    return current;
  }

  private isEmpty(raw: unknown): boolean {
    return raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "");
  }

  text(path: string, code: string, label: string, required = true): string | null {
    const raw = this.value(path);
    if (this.isEmpty(raw)) {
      if (required) this.add(code, path, `Заполните поле «${label}»`);
      return null;
    }
    return String(raw).trim();
  }

  money(path: string, code: string, label: string, required = true): number | null {
    const raw = this.value(path);
    if (this.isEmpty(raw)) {
      if (required) this.add(code, path, `Заполните поле «${label}»`);
      return null;
    }
    const cents = parseCents(raw);
    if (cents === null) {
      this.add(code, path, `«${label}»: введите число`);
      return null;
    }
    return cents;
  }

  number(path: string, code: string, label: string, required = true): number | null {
    const raw = this.value(path);
    if (this.isEmpty(raw)) {
      if (required) this.add(code, path, `Заполните поле «${label}»`);
      return null;
    }
    const parsed = Number(String(raw).replace(",", "."));
    if (!Number.isFinite(parsed)) {
      this.add(code, path, `«${label}»: введите число`);
      return null;
    }
    return parsed;
  }

  iso(path: string, code: string, label: string, required = true): string | null {
    const raw = this.text(path, code, label, required);
    if (raw === null) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    const valid =
      match !== null &&
      new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDate() === Number(match[3]);
    if (!valid) {
      this.add(code, path, `«${label}»: укажите дату в формате ГГГГ-ММ-ДД`);
      return null;
    }
    return raw;
  }

  rows(path: string): { index: number; row: Record<string, unknown> }[] {
    const raw = this.value(path);
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((row, index) =>
      row !== null && typeof row === "object" && !Array.isArray(row)
        ? [{ index, row: row as Record<string, unknown> }]
        : [],
    );
  }
}

function checkInn(checker: Checker, path: string, label: string, code: string, required = true, severity: "error" | "warning" = "error"): string | null {
  const raw = checker.text(path, code, label, required);
  if (raw === null) return null;
  if (!/^\d+$/.test(raw) || (raw.length !== 10 && raw.length !== 12)) {
    checker.add(code, path, `${label}: ИНН — 10 цифр (юрлицо) или 12 цифр (ИП)`, severity);
    return null;
  }
  if (!innIsValid(raw)) checker.add("INN-CHECKSUM", path, `${label}: неверная контрольная цифра ИНН`, severity);
  return raw;
}

function checkKpp(
  checker: Checker,
  path: string,
  inn: string | null,
  label: string,
  code: string,
  severity: "error" | "warning" = "error",
): void {
  if (inn === null) return;
  const kpp = checker.text(path, code, label, false);
  if (inn.length === 10) {
    if (kpp === null) checker.add(code, path, `${label}: для юрлица КПП обязателен (9 цифр)`, severity);
    else if (!/^\d{9}$/.test(kpp)) checker.add(code, path, `${label}: КПП — ровно 9 цифр`, severity);
  } else if (kpp) {
    checker.add(code, path, `${label}: для ИП (ИНН из 12 цифр) КПП не заполняется`, severity);
  }
}

// ---- Документы -------------------------------------------------------------

function validateBalance(data: Record<string, unknown>, today: string): Issue[] {
  const c = new Checker(data, today);
  c.text("organization", "BAL-01", "Организация");
  const reportDate = c.iso("report_date", "BAL-08", "Дата баланса");
  if (reportDate && reportDate > today) c.add("BAL-08", "report_date", "Дата баланса не может быть позже текущей даты");

  const values: Record<string, number> = {};
  let missing = false;
  for (const [code, label] of BALANCE_LINES) {
    const value = c.money(`lines.${code}`, "BAL-01", `Строка ${code} «${label}»`);
    if (value === null) missing = true;
    else values[code] = value;
  }
  if (missing) return c.issues;

  const sumCheck = (total: string, parts: string[], code: string) => {
    const expected = parts.reduce((sum, part) => sum + values[part], 0);
    if (!moneyEq(values[total], expected)) {
      c.add(code, `lines.${total}`, `Строка ${total} = ${fmt(values[total])}, а сумма строк ${parts.join(" + ")} = ${fmt(expected)}`);
    }
  };
  sumCheck("1100", ["1110", "1150"], "BAL-02");
  sumCheck("1200", ["1210", "1230", "1250"], "BAL-02");
  sumCheck("1600", ["1100", "1200"], "BAL-02");
  sumCheck("1300", ["1310", "1370"], "BAL-03");
  sumCheck("1400", ["1410"], "BAL-03");
  sumCheck("1500", ["1510", "1520"], "BAL-03");
  sumCheck("1700", ["1300", "1400", "1500"], "BAL-03");

  if (!moneyEq(values["1600"], values["1700"])) {
    c.add(
      "BAL-04",
      "lines.1700",
      `Актив (${fmt(values["1600"])}) не равен пассиву (${fmt(values["1700"])}), разница ${fmt(Math.abs(values["1600"] - values["1700"]))}`,
    );
  }
  for (const code of ["1600", "1700"]) {
    if (values[code] < 0) c.add("BAL-05", `lines.${code}`, "Валюта баланса не может быть отрицательной");
  }
  for (const [code, label] of BALANCE_LINES) {
    if (code === "1370" || code === "1600" || code === "1700") continue;
    if (values[code] < 0) c.add("BAL-06", `lines.${code}`, `Строка ${code} «${label}» не может быть отрицательной`);
  }
  if (values["1370"] < 0) {
    c.add("BAL-07", "lines.1370", "Отрицательная нераспределённая прибыль означает непокрытый убыток", "warning");
  }
  return c.issues;
}

function validateInvoice(data: Record<string, unknown>, today: string): Issue[] {
  const c = new Checker(data, today);
  c.text("number", "INV-REQ", "Номер счёт-фактуры");
  const docDate = c.iso("date", "INV-06", "Дата");
  if (docDate && docDate > today) c.add("INV-06", "date", "Дата счёт-фактуры не может быть позже текущей даты");

  c.text("seller.name", "INV-REQ", "Продавец: наименование");
  const sellerInn = checkInn(c, "seller.inn", "ИНН продавца", "INV-04");
  checkKpp(c, "seller.kpp", sellerInn, "КПП продавца", "INV-05");

  c.text("buyer.name", "INV-REQ", "Покупатель: наименование");
  const buyerInn = checkInn(c, "buyer.inn", "ИНН покупателя", "INV-08", false, "warning");
  checkKpp(c, "buyer.kpp", buyerInn, "КПП покупателя", "INV-08", "warning");

  const rate = c.number("vat_rate", "INV-01", "Ставка НДС");
  if (rate !== null && !VAT_RATES.includes(rate)) c.add("INV-01", "vat_rate", "Ставка НДС должна быть 20%, 10% или 0%");

  const net = c.money("net_total", "INV-07", "Сумма без НДС");
  const vat = c.money("vat_amount", "INV-01", "Сумма НДС");
  const total = c.money("total", "INV-03", "Всего к оплате");
  const gross = c.money("gross_total", "INV-02", "Сумма с НДС", false);

  const rows = c.rows("items");
  if (rows.length === 0) c.add("INV-07", "items", "Добавьте хотя бы одну позицию");
  let itemsSum = 0;
  let itemsComplete = rows.length > 0;
  for (const { index } of rows) {
    const itemNet = c.money(`items[${index}].net`, "INV-07", `Позиция ${index + 1}: сумма без НДС`);
    if (itemNet === null) itemsComplete = false;
    else itemsSum += itemNet;
  }
  if (net !== null && itemsComplete && !moneyEq(net, itemsSum)) {
    c.add("INV-07", "net_total", `Сумма без НДС ${fmt(net)} не равна сумме позиций ${fmt(itemsSum)}`);
  }

  if (net !== null && vat !== null && rate !== null && VAT_RATES.includes(rate)) {
    const expectedVat = Math.round((net * rate) / 100);
    if (!moneyEq(vat, expectedVat)) {
      c.add("INV-01", "vat_amount", `Сумма НДС ${fmt(vat)}, ожидалось ${fmt(expectedVat)} (${rate}% от ${fmt(net)})`);
    }
  }

  if (gross !== null && vat !== null && rate !== null && rate > 0) {
    const expectedFromGross = Math.round((gross * rate) / (100 + rate));
    if (!moneyEq(vat, expectedFromGross)) {
      c.add("INV-02", "vat_amount", `При сумме с НДС ${fmt(gross)} НДС должен быть ${fmt(expectedFromGross)}`);
    }
  }

  if (net !== null && vat !== null && total !== null && !moneyEq(total, net + vat)) {
    c.add("INV-03", "total", `Всего к оплате ${fmt(total)}, ожидалось ${fmt(net + vat)}`);
  }
  return c.issues;
}

function validatePaymentOrder(data: Record<string, unknown>, today: string): Issue[] {
  const c = new Checker(data, today);
  c.text("number", "PP-REQ", "Номер поручения");
  const docDate = c.iso("date", "PP-06", "Дата");
  if (docDate && docDate > today) c.add("PP-06", "date", "Дата платёжного поручения не может быть позже текущей даты");

  const amount = c.money("amount", "PP-05", "Сумма");
  if (amount !== null && amount <= 0) c.add("PP-05", "amount", "Сумма платежа должна быть больше нуля");

  const words = c.text("amount_words", "PP-01", "Сумма прописью");
  if (amount !== null && amount > 0 && words !== null) {
    const expected = amountToWordsRub(amount);
    if (normalizeWords(words) !== normalizeWords(expected)) {
      c.add("PP-01", "amount_words", `Сумма прописью не соответствует сумме цифрами. Ожидалось: «${expected}»`);
    }
  }

  for (const [side, label] of [["payer", "Плательщик"], ["payee", "Получатель"]] as const) {
    c.text(`${side}.name`, "PP-REQ", `${label}: наименование`);
    const inn = checkInn(c, `${side}.inn`, `ИНН (${label.toLowerCase()})`, "PP-02");
    checkKpp(c, `${side}.kpp`, inn, `КПП (${label.toLowerCase()})`, "PP-03");
  }

  const kbk = c.text("kbk", "PP-04", "КБК");
  if (kbk !== null) {
    if (!/^\d{20}$/.test(kbk)) c.add("PP-04", "kbk", "КБК — ровно 20 цифр");
    else if (/^0+$/.test(kbk)) c.add("PP-04", "kbk", "КБК не может состоять только из нулей", "warning");
  }

  const oktmo = c.text("oktmo", "PP-07", "ОКТМО", false);
  if (oktmo !== null && !/^(\d{8}|\d{11})$/.test(oktmo)) c.add("PP-07", "oktmo", "ОКТМО — 8 или 11 цифр", "warning");

  c.text("purpose", "PP-REQ", "Назначение платежа");
  return c.issues;
}

function validatePayroll(data: Record<string, unknown>, today: string): Issue[] {
  const c = new Checker(data, today);
  c.text("period", "PAY-REQ", "Период");
  c.text("employee_name", "PAY-REQ", "ФИО сотрудника");

  const salary = c.money("salary", "PAY-REQ", "Оклад");
  const bonus = c.money("bonus", "PAY-REQ", "Премия", false) ?? 0;
  const ndfl = c.money("ndfl", "PAY-01", "НДФЛ");
  const contributions = c.money("contributions", "PAY-02", "Страховые взносы");
  const toPay = c.money("to_pay", "PAY-03", "К выплате");

  const deductions: number[] = [];
  for (const { index, row } of c.rows("deductions")) {
    const name = String(row.name ?? "").trim();
    const amount = c.money(`deductions[${index}].amount`, "PAY-04", `Удержание ${index + 1}`);
    if (name && name.toLowerCase().includes("взнос")) {
      c.add("PAY-06", `deductions[${index}].name`, "Страховые взносы не удерживаются из зарплаты");
    }
    if (amount !== null) deductions.push(amount);
  }

  if (salary === null || ndfl === null || toPay === null) return c.issues;

  const base = salary + bonus;
  for (const [name, value] of [["salary", salary], ["bonus", bonus], ["ndfl", ndfl]] as const) {
    if (value < 0) c.add("PAY-05", name, "Сумма не может быть отрицательной");
  }
  if (deductions.some((amount) => amount < 0)) c.add("PAY-05", "deductions", "Удержания не могут быть отрицательными");

  const expectedNdfl = Math.round(base * 0.13);
  if (!moneyEq(ndfl, expectedNdfl)) c.add("PAY-01", "ndfl", `НДФЛ ${fmt(ndfl)}, ожидалось ${fmt(expectedNdfl)} (ставка 13%)`);

  if (contributions !== null) {
    const expectedContributions = Math.round(base * 0.302);
    if (!moneyEq(contributions, expectedContributions)) {
      c.add("PAY-02", "contributions", `Страховые взносы ${fmt(contributions)}, ожидалось ${fmt(expectedContributions)}`);
    }
  }

  const totalDeductions = ndfl + deductions.reduce((sum, amount) => sum + amount, 0);
  if (totalDeductions > base) {
    c.add("PAY-04", "deductions", `Сумма удержаний ${fmt(totalDeductions)} превышает начисления ${fmt(base)}`);
  }

  const expectedToPay = base - totalDeductions;
  if (!moneyEq(toPay, expectedToPay)) c.add("PAY-03", "to_pay", `К выплате ${fmt(toPay)}, ожидалось ${fmt(expectedToPay)}`);
  return c.issues;
}

function validateAct(data: Record<string, unknown>, today: string): Issue[] {
  const c = new Checker(data, today);
  c.text("number", "ACT-REQ", "Номер акта");
  const actDate = c.iso("act_date", "ACT-03", "Дата акта");
  const signedDate = c.iso("signed_date", "ACT-03", "Дата подписания", false);
  c.text("executor", "ACT-REQ", "Исполнитель");
  c.text("customer", "ACT-REQ", "Заказчик");

  const rows = c.rows("rows");
  if (rows.length === 0) c.add("ACT-REQ", "rows", "Добавьте хотя бы одну позицию");

  let total = 0;
  let complete = rows.length > 0;
  for (const { index } of rows) {
    const number = index + 1;
    c.text(`rows[${index}].name`, "ACT-REQ", `Позиция ${number}: наименование`);
    const qty = c.number(`rows[${index}].qty`, "ACT-05", `Позиция ${number}: количество`);
    const price = c.money(`rows[${index}].price`, "ACT-05", `Позиция ${number}: цена`);
    const amount = c.money(`rows[${index}].amount`, "ACT-01", `Позиция ${number}: сумма`);

    if (qty !== null && qty <= 0) c.add("ACT-05", `rows[${index}].qty`, "Количество должно быть больше нуля");
    if (price !== null && price < 0) c.add("ACT-05", `rows[${index}].price`, "Цена не может быть отрицательной");

    if (qty !== null && price !== null && amount !== null) {
      const expected = Math.round(qty * price);
      if (!moneyEq(amount, expected)) c.add("ACT-01", `rows[${index}].amount`, `Количество × цена = ${fmt(expected)}, указано ${fmt(amount)}`);
    }
    if (amount === null) complete = false;
    else total += amount;
  }

  const totalValue = c.money("total", "ACT-02", "Итого");
  if (complete && totalValue !== null && !moneyEq(totalValue, total)) {
    c.add("ACT-02", "total", `Итого ${fmt(totalValue)}, сумма позиций ${fmt(total)}`);
  }

  if (actDate !== null) {
    if (signedDate !== null && actDate > signedDate) c.add("ACT-03", "act_date", "Дата акта не может быть позже даты подписания");
    else if (signedDate === null && actDate > today) c.add("ACT-03", "act_date", "Дата акта не может быть позже текущей даты");
  }
  if (signedDate !== null && signedDate > today) c.add("ACT-03", "signed_date", "Дата подписания не может быть позже текущей даты");
  return c.issues;
}

const VALIDATORS: Record<string, (data: Record<string, unknown>, today: string) => Issue[]> = {
  balance: validateBalance,
  invoice: validateInvoice,
  payment_order: validatePaymentOrder,
  payroll: validatePayroll,
  act: validateAct,
};

export interface ValidationResult {
  valid: boolean;
  errors_count: number;
  warnings_count: number;
  issues: Issue[];
}

/** Проверяет документ и возвращает отчёт: valid, счётчики и список замечаний с путями полей. */
export function validateDocument(docType: string, data: unknown, today: string = todayIso()): ValidationResult {
  const payload = data !== null && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const validator = VALIDATORS[docType];
  const issues = validator ? validator(payload, today) : [];
  const errors = issues.filter((issue) => issue.severity === "error").length;
  return { valid: errors === 0, errors_count: errors, warnings_count: issues.length - errors, issues };
}
