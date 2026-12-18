/** Формы конструктора документов (повтор backend/app/services/validation/templates.py). */

export interface TemplateColumn {
  key: string;
  label: string;
  type: string;
}

export interface TemplateField {
  key: string;
  label: string;
  type: string;
  required: boolean;
  hint: string | null;
  columns: TemplateColumn[];
}

export interface TemplateSection {
  title: string;
  fields: TemplateField[];
}

export interface DocTemplate {
  doc_type: string;
  title: string;
  description: string;
  sections: TemplateSection[];
}

/** Строки баланса: код, название, раздел. Итоги студент вводит сам, система их сверяет. */
export const BALANCE_LINES: [string, string, "assets" | "liabilities"][] = [
  ["1110", "Нематериальные активы", "assets"],
  ["1150", "Основные средства", "assets"],
  ["1100", "Итого по разделу I", "assets"],
  ["1210", "Запасы", "assets"],
  ["1230", "Дебиторская задолженность", "assets"],
  ["1250", "Денежные средства", "assets"],
  ["1200", "Итого по разделу II", "assets"],
  ["1600", "БАЛАНС (актив)", "assets"],
  ["1310", "Уставный капитал", "liabilities"],
  ["1370", "Нераспределённая прибыль (непокрытый убыток)", "liabilities"],
  ["1300", "Итого по разделу III", "liabilities"],
  ["1410", "Заёмные средства (долгосрочные)", "liabilities"],
  ["1400", "Итого по разделу IV", "liabilities"],
  ["1510", "Заёмные средства (краткосрочные)", "liabilities"],
  ["1520", "Кредиторская задолженность", "liabilities"],
  ["1500", "Итого по разделу V", "liabilities"],
  ["1700", "БАЛАНС (пассив)", "liabilities"],
];

function field(
  key: string,
  label: string,
  type = "text",
  required = true,
  hint: string | null = null,
  columns: TemplateColumn[] = [],
): TemplateField {
  return { key, label, type, required, hint, columns };
}

function column(key: string, label: string, type = "text"): TemplateColumn {
  return { key, label, type };
}

function balanceFields(section: "assets" | "liabilities"): TemplateField[] {
  return BALANCE_LINES.filter(([, , lineSection]) => lineSection === section).map(([code, label]) =>
    field(`lines.${code}`, `${code} — ${label}`, "money", true, "Итоговые строки вводите вручную, система их сверит"),
  );
}

export const TEMPLATE_LIST: DocTemplate[] = [
  {
    doc_type: "balance",
    title: "Бухгалтерский баланс",
    description: "Форма баланса: актив должен равняться пассиву, итоги разделов — сходиться с суммами строк.",
    sections: [
      {
        title: "Реквизиты",
        fields: [
          field("organization", "Организация"),
          field("report_date", "Дата баланса (на отчётную дату)", "date"),
        ],
      },
      { title: "Актив", fields: balanceFields("assets") },
      { title: "Пассив", fields: balanceFields("liabilities") },
    ],
  },
  {
    doc_type: "invoice",
    title: "Счёт-фактура",
    description: "НДС = сумма без НДС × ставка; всего = сумма без НДС + НДС.",
    sections: [
      {
        title: "Реквизиты",
        fields: [
          field("number", "Номер"),
          field("date", "Дата", "date", true, "Не позже текущей даты"),
          field("vat_rate", "Ставка НДС, %", "percent", true, "20, 10 или 0"),
        ],
      },
      {
        title: "Продавец",
        fields: [
          field("seller.name", "Наименование"),
          field("seller.inn", "ИНН", "digits", true, "10 цифр (юрлицо) или 12 (ИП)"),
          field("seller.kpp", "КПП", "digits", false, "9 цифр для юрлица; для ИП пусто"),
        ],
      },
      {
        title: "Покупатель",
        fields: [
          field("buyer.name", "Наименование"),
          field("buyer.inn", "ИНН", "digits", false),
          field("buyer.kpp", "КПП", "digits", false),
        ],
      },
      {
        title: "Позиции",
        fields: [
          field("items", "Позиции", "table", true, null, [column("name", "Наименование"), column("net", "Сумма без НДС", "money")]),
        ],
      },
      {
        title: "Итоги",
        fields: [
          field("net_total", "Сумма без НДС", "money"),
          field("vat_amount", "Сумма НДС", "money"),
          field("total", "Всего к оплате", "money"),
          field("gross_total", "Сумма с НДС (если цены с НДС)", "money", false),
        ],
      },
    ],
  },
  {
    doc_type: "payment_order",
    title: "Платёжное поручение",
    description: "Сумма прописью должна совпадать с суммой цифрами; ИНН/КПП и КБК проверяются по формату.",
    sections: [
      {
        title: "Реквизиты",
        fields: [
          field("number", "Номер поручения"),
          field("date", "Дата", "date"),
          field("amount", "Сумма (цифрами), руб.", "money"),
          field("amount_words", "Сумма прописью"),
          field("purpose", "Назначение платежа"),
        ],
      },
      {
        title: "Плательщик",
        fields: [
          field("payer.name", "Наименование"),
          field("payer.inn", "ИНН", "digits"),
          field("payer.kpp", "КПП", "digits", false),
        ],
      },
      {
        title: "Получатель",
        fields: [
          field("payee.name", "Наименование"),
          field("payee.inn", "ИНН", "digits"),
          field("payee.kpp", "КПП", "digits", false),
        ],
      },
      {
        title: "Бюджетная классификация",
        fields: [
          field("kbk", "КБК", "digits", true, "20 цифр"),
          field("oktmo", "ОКТМО", "digits", false, "8 или 11 цифр"),
        ],
      },
    ],
  },
  {
    doc_type: "payroll",
    title: "Расчёт заработной платы",
    description:
      "НДФЛ = (оклад + премия) × 13%; взносы = (оклад + премия) × ставка; к выплате = начисления − удержания.",
    sections: [
      {
        title: "Сотрудник и период",
        fields: [field("period", "Период", "text", true, "Например, 2025-12"), field("employee_name", "ФИО сотрудника")],
      },
      {
        title: "Начисления",
        fields: [field("salary", "Оклад", "money"), field("bonus", "Премия", "money", false)],
      },
      {
        title: "Удержания и выплаты",
        fields: [
          field("ndfl", "НДФЛ", "money"),
          field("contributions", "Страховые взносы (расход работодателя)", "money"),
          field("deductions", "Прочие удержания", "table", false, null, [
            column("name", "Наименование"),
            column("amount", "Сумма", "money"),
          ]),
          field("to_pay", "К выплате", "money"),
        ],
      },
    ],
  },
  {
    doc_type: "act",
    title: "Акт выполненных работ",
    description: "Сумма позиции = количество × цена; итого = сумма позиций; дата акта не позже даты подписи.",
    sections: [
      {
        title: "Реквизиты",
        fields: [
          field("number", "Номер акта"),
          field("act_date", "Дата акта", "date"),
          field("signed_date", "Дата подписания", "date", false),
          field("executor", "Исполнитель"),
          field("customer", "Заказчик"),
        ],
      },
      {
        title: "Работы и услуги",
        fields: [
          field("rows", "Позиции", "table", true, null, [
            column("name", "Наименование"),
            column("qty", "Количество", "number"),
            column("price", "Цена", "money"),
            column("amount", "Сумма", "money"),
          ]),
          field("total", "Итого", "money"),
        ],
      },
    ],
  },
];

export const TEMPLATES: Record<string, DocTemplate> = Object.fromEntries(
  TEMPLATE_LIST.map((template) => [template.doc_type, template]),
);
