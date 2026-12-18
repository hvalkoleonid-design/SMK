# LMS колледжа СМК — архитектура, схема БД, API, бизнес-правила, план

Версия документа: 1.0 (ШАГ 1)

---

## 0. Ключевые решения

| Область | Решение | Почему |
|---|---|---|
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind CSS, shadcn/ui, Monaco Editor (шаг 5) | Требование заказчика; App Router даёт разделение ролевых разделов по папкам |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2 | Требование заказчика; Python — родной язык для flake8 и валидации бухгалтерских документов |
| БД | PostgreSQL 16 | Требование заказчика; JSONB для гибких полей документов и результатов проверок |
| Идентификация | **Без авторизации, паролей и JWT.** Выбор роли на главной → выбор профиля из справочника (ФИО) → профиль сохраняется в `localStorage`, фронтенд передаёт заголовок `X-Profile-Id` | Требование заказчика. Заголовок — это способ «узнать, кто выбран», а не защита |
| Компилятор | **Собственный инстанс Piston** в docker-compose (`ghcr.io/engineer-man/piston`) | Публичный API `emkc.org/api/v2/piston` с 15.02.2026 работает только по whitelist; учебные проекты в нём явно не получают ключ. Альтернатива — Judge0 CE (self-hosted), подключаемая через общий интерфейс |
| Статический анализ (PEP8) | `flake8` внутри backend-процесса на временном файле | Это статический анализ (код не исполняется), поэтому безопасно запускать его в backend, а не в песочнице |
| Валидация документов | Чистые Python-функции без обращения к БД, покрываются pytest | Тестируемость, детерминированность, возможность переиспользования |
| Миграции | Alembic | Стандарт для SQLAlchemy |

> **Важно про песочницу предпросмотра.** Превью платформы рассчитано на Next.js + Drizzle, а FastAPI-бэкенд по требованию заказчика запускается отдельным сервисом через docker-compose. Если понадобится, чтобы всё работало прямо в превью, бэкенд можно перенести в Next.js Route Handlers + Drizzle. Схема ниже переносится 1:1 (типы и таблицы совпадают с PostgreSQL). Решение зафиксировано: **используем FastAPI, как просил заказчик.**

---

## 1. Схема базы данных (PostgreSQL)

### 1.1. Сущности и связи

- `groups` 1 — N `users` (студенты группы)
- `groups` 1 — N `lessons` 1 — N `attendance` N — 1 `users`
- `materials` 1 — 0..1 `assignments` 1 — N `assignment_tests`
- `assignments` 1 — N `submissions` N — 1 `users` (студент)
- `submissions` 0..1 — 1 `documents` (для заданий-документов)
- `assignments` 1 — N `grades` (одна актуальная оценка на пару «задание + студент»)
- `documents` N — 1 `users` (студент-владелец)

### 1.2. DDL

```sql
-- ===== Перечисления =====
CREATE TYPE user_role        AS ENUM ('teacher', 'student');
CREATE TYPE specialty_code   AS ENUM ('09.02.07', '38.02.01');
CREATE TYPE material_kind    AS ENUM ('lecture', 'video', 'practice');
CREATE TYPE task_kind        AS ENUM ('stdio', 'unit', 'style', 'document');
CREATE TYPE code_language    AS ENUM ('python', 'cpp', 'javascript');
CREATE TYPE doc_type         AS ENUM ('balance', 'invoice', 'payment_order', 'payroll', 'act');
CREATE TYPE submission_status AS ENUM ('pending', 'checked', 'graded');
CREATE TYPE attendance_status AS ENUM ('present', 'absent', 'late', 'excused');

-- ===== Groups: учебные группы =====
CREATE TABLE groups (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name            VARCHAR(50)  NOT NULL UNIQUE,         -- например, «ИС-21»
  specialty_code  specialty_code NOT NULL,
  course          SMALLINT     NOT NULL CHECK (course BETWEEN 1 AND 4),
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ===== Users: преподаватели и студенты (без паролей) =====
CREATE TABLE users (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  role            user_role    NOT NULL,
  full_name       VARCHAR(150) NOT NULL,
  specialty_code  specialty_code,                        -- только для студентов
  group_id        BIGINT REFERENCES groups(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT users_role_shape CHECK (
    (role = 'teacher' AND specialty_code IS NULL AND group_id IS NULL)
 OR (role = 'student' AND specialty_code IS NOT NULL)
  )
);
CREATE INDEX ix_users_group ON users(group_id);

-- ===== Materials: лекции, видео, практические (описания) =====
CREATE TABLE materials (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind            material_kind NOT NULL,
  title           VARCHAR(200) NOT NULL,
  description     TEXT,
  specialty_code  specialty_code NOT NULL,               -- кому показывать
  group_id        BIGINT REFERENCES groups(id) ON DELETE CASCADE, -- NULL = вся специальность
  text_content    TEXT,                                  -- текстовая лекция (markdown)
  file_path       VARCHAR(500),                          -- PDF в хранилище
  file_name       VARCHAR(255),
  mime_type       VARCHAR(100),
  video_url       VARCHAR(500),                          -- ссылка на видео (YouTube/RuTube/файл)
  is_published    BOOLEAN      NOT NULL DEFAULT true,
  created_by      BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT materials_video_url CHECK (kind <> 'video' OR video_url IS NOT NULL),
  CONSTRAINT materials_lecture_body CHECK (kind <> 'lecture' OR text_content IS NOT NULL OR file_path IS NOT NULL)
);
CREATE INDEX ix_materials_spec_group ON materials(specialty_code, group_id);

-- ===== Assignments: практические задания (1:1 с материалом типа practice) =====
CREATE TABLE assignments (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  material_id     BIGINT NOT NULL UNIQUE REFERENCES materials(id) ON DELETE CASCADE,
  specialty_code  specialty_code NOT NULL,
  task_kind       task_kind    NOT NULL,
  language        code_language,                         -- только для 09.02.07
  statement       TEXT         NOT NULL,                 -- условие задачи
  starter_code    TEXT,                                  -- заготовка в редакторе
  document_type   doc_type,                              -- только для 38.02.01
  max_score       NUMERIC(5,2) NOT NULL DEFAULT 100 CHECK (max_score > 0),
  time_limit_ms   INTEGER      NOT NULL DEFAULT 5000,    -- лимит времени, по ТЗ 5 с
  memory_limit_mb INTEGER      NOT NULL DEFAULT 256,     -- лимит памяти, по ТЗ 256 MB
  deadline        TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT assignments_code_lang CHECK (
    specialty_code <> '09.02.07' OR (task_kind IN ('stdio','unit','style') AND language IS NOT NULL)
  ),
  CONSTRAINT assignments_doc_type CHECK (
    specialty_code <> '38.02.01' OR (task_kind = 'document' AND document_type IS NOT NULL)
  )
);
CREATE INDEX ix_assignments_spec ON assignments(specialty_code);

-- ===== Assignment tests: тесты для stdio/unit и эталоны =====
CREATE TABLE assignment_tests (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  assignment_id   BIGINT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  position        INTEGER NOT NULL DEFAULT 0,
  is_hidden       BOOLEAN NOT NULL DEFAULT false,        -- скрытые тесты не показываются студенту
  weight          NUMERIC(5,2) NOT NULL DEFAULT 1 CHECK (weight > 0),
  stdin           TEXT,                                  -- для stdio
  expected_output TEXT,                                  -- для stdio
  call_expr       VARCHAR(500),                          -- для unit: например, "solve(2, 3)"
  expected_value  TEXT,                                  -- для unit: ожидаемое значение (JSON)
  UNIQUE (assignment_id, position)
);

-- ===== Submissions: отправленные решения (код или документ) =====
CREATE TABLE submissions (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  assignment_id   BIGINT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id     BIGINT REFERENCES documents(id) ON DELETE SET NULL,
  language        code_language,
  source_code     TEXT,                                  -- для 09.02.07
  status          submission_status NOT NULL DEFAULT 'pending',
  attempt_no      INTEGER NOT NULL DEFAULT 1,
  check_report    JSONB,                                 -- результаты тестов / ошибки валидации / PEP8
  submitted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  checked_at      TIMESTAMPTZ,
  UNIQUE (assignment_id, student_id, attempt_no)
);
CREATE INDEX ix_submissions_student ON submissions(student_id);
CREATE INDEX ix_submissions_assignment ON submissions(assignment_id);

-- ===== Documents: черновики и отправленные документы 38.02.01 =====
CREATE TABLE documents (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assignment_id   BIGINT REFERENCES assignments(id) ON DELETE SET NULL, -- NULL = свободный черновик
  doc_type        doc_type NOT NULL,
  title           VARCHAR(200) NOT NULL,
  data            JSONB NOT NULL DEFAULT '{}'::jsonb,   -- поля документа (схема по doc_type)
  last_check      JSONB,                                 -- последний отчёт автопроверки
  last_checked_at TIMESTAMPTZ,
  is_submitted    BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_documents_student ON documents(student_id);

-- ===== Grades: текущая оценка студента по заданию =====
CREATE TABLE grades (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  assignment_id   BIGINT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  submission_id   BIGINT REFERENCES submissions(id) ON DELETE SET NULL,
  score           NUMERIC(5,2) NOT NULL CHECK (score >= 0),
  feedback        TEXT,                                  -- фидбек преподавателя
  graded_by       BIGINT REFERENCES users(id) ON DELETE SET NULL,
  graded_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (assignment_id, student_id)
);

-- ===== Lessons и Attendance: журнал посещения =====
CREATE TABLE lessons (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  group_id        BIGINT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  lesson_date     DATE NOT NULL,
  topic           VARCHAR(200),
  UNIQUE (group_id, lesson_date, topic)
);

CREATE TABLE attendance (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lesson_id       BIGINT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  student_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status          attendance_status NOT NULL,
  UNIQUE (lesson_id, student_id)
);
CREATE INDEX ix_attendance_student ON attendance(student_id);
```

### 1.3. Правила вычисляемых показателей

- **Журнал успеваемости:** матрица «студенты группы × задания» (LEFT JOIN `grades`). Пустая ячейка = не сдано.
- **Посещаемость, %:** `(present + late) / (всего занятий − excused) × 100`. `excused` исключается из знаменателя.
- **Статус задания студента:** нет submission → «не сдано»; есть submission в `pending/checked` → «на проверке»; есть `grades` → «оценено».

---

## 2. Архитектура API

### 2.1. Общие правила

- Префикс: `/api/v1`. Формат: JSON, кодировка UTF-8. Даты — ISO 8601.
- Идентификация: заголовок `X-Profile-Id: <users.id>`. Зависимость `get_profile` только читает пользователя; `require_teacher` и `require_student(specialty)` проверяют роль, чтобы интерфейсы не смешивались. Это не защита.
- Ошибки: `{"detail": "...", "code": "VALIDATION_ERROR | NOT_FOUND | FORBIDDEN_ROLE | ...", "errors": [...]}`.
- Файлы: `multipart/form-data`, лимит 20 MB, хранение в `UPLOAD_DIR` (volume), в БД — путь.
- Документация OpenAPI: автоматически `/docs`.
- Health: `GET /api/v1/health` → `{"status": "ok", "db": "ok", "piston": "ok|unavailable"}`.

### 2.2. Вход и справочники (без авторизации)

| Метод | Путь | Кто | Описание |
|---|---|---|---|
| GET | `/profiles?role=teacher` | Все | Список преподавателей |
| GET | `/profiles?role=student&specialty=09.02.07&group_id=...` | Все | Список студентов для выбора профиля |
| GET | `/profiles/{id}` | Все | Профиль текущего пользователя |
| GET | `/groups?specialty=...` | Все | Список групп |

### 2.3. Преподаватель (`require_teacher`)

**Группы и студенты**

| Метод | Путь | Описание |
|---|---|---|
| GET | `/teacher/groups` | Список групп с количеством студентов |
| POST | `/teacher/groups` | Создать группу |
| PATCH | `/teacher/groups/{id}` | Изменить группу |
| DELETE | `/teacher/groups/{id}` | Удалить группу (если пустая) |
| GET | `/teacher/groups/{id}/students` | Студенты группы |
| POST | `/teacher/students` | Добавить студента (ФИО, специальность, группа) |
| POST | `/teacher/students/import` | Импорт списка из CSV (ФИО;специальность;группа) |
| PATCH | `/teacher/students/{id}` | Изменить студента / перевести в другую группу |
| DELETE | `/teacher/students/{id}` | Удалить студента |

**Материалы (CRUD)**

| Метод | Путь | Описание |
|---|---|---|
| GET | `/teacher/materials?specialty=&group_id=&kind=` | Список материалов |
| POST | `/teacher/materials` | Создать материал (`kind`: lecture / video / practice) |
| GET | `/teacher/materials/{id}` | Карточка материала |
| PATCH | `/teacher/materials/{id}` | Изменить материал |
| DELETE | `/teacher/materials/{id}` | Удалить материал (и файл) |
| POST | `/teacher/materials/{id}/file` | Загрузить PDF к лекции |
| GET | `/teacher/materials/{id}/file` | Скачать файл |

**Задания и тесты**

| Метод | Путь | Описание |
|---|---|---|
| POST | `/teacher/materials/{id}/assignment` | Создать задание к практическому материалу |
| PATCH | `/teacher/assignments/{id}` | Изменить задание (условие, язык, тип, дедлайн, лимиты) |
| PUT | `/teacher/assignments/{id}/tests` | Заменить набор тестов (stdio / unit) целиком |
| POST | `/teacher/assignments/{id}/tests/import` | Загрузить тесты JSON-файлом |
| POST | `/teacher/assignments/{id}/dry-run` | Прогнать эталонное решение через тесты (проверка тестов) |

**Просмотр работ и оценки**

| Метод | Путь | Описание |
|---|---|---|
| GET | `/teacher/assignments/{id}/submissions?group_id=&status=` | Работы студентов по заданию |
| GET | `/teacher/submissions/{id}` | Работа: код/документ, отчёт проверки, история попыток |
| PUT | `/teacher/submissions/{id}/grade` | Выставить оценку и фидбек (создаёт/обновляет `grades`) |

**Журнал**

| Метод | Путь | Описание |
|---|---|---|
| GET | `/teacher/groups/{id}/journal` | Таблица: студенты × задания (оценки) + % посещаемости |
| GET | `/teacher/groups/{id}/lessons` | Список занятий группы |
| POST | `/teacher/groups/{id}/lessons` | Создать занятие (дата, тема) |
| GET | `/teacher/lessons/{id}/attendance` | Посещаемость занятия |
| PUT | `/teacher/lessons/{id}/attendance` | Массово сохранить посещаемость (`[{student_id, status}]`) |
| GET | `/teacher/journal/export?group_id=&format=csv` | Экспорт журнала в CSV |

### 2.4. Студент 09.02.07 и 38.02.01 (`require_student`)

**Материалы**

| Метод | Путь | Описание |
|---|---|---|
| GET | `/student/materials?kind=` | Опубликованные материалы своей специальности и группы |
| GET | `/student/materials/{id}` | Карточка материала |
| GET | `/student/materials/{id}/file` | Скачать PDF |

**Задания и отправка решений**

| Метод | Путь | Описание |
|---|---|---|
| GET | `/student/assignments/{id}` | Условие, стартовый код, видимые тесты, дедлайн, мой статус |
| POST | `/student/assignments/{id}/submit` | Отправить решение (код или `document_id`); сохраняется в `submissions` |
| GET | `/student/assignments/{id}/submissions` | Мои попытки по заданию |
| GET | `/student/submissions/{id}` | Мой отчёт проверки и фидбек |

**Журнал и посещаемость (только своё)**

| Метод | Путь | Описание |
|---|---|---|
| GET | `/student/grades` | Мои оценки по заданиям |
| GET | `/student/attendance` | Мои посещения и процент |

### 2.5. Студент 09.02.07 — компилятор (`require_student("09.02.07")`)

| Метод | Путь | Описание |
|---|---|---|
| POST | `/execution/run` | Свободный запуск кода с произвольным stdin («Запустить»). Без записи в БД. Таймаут 5 с, память 256 MB |
| POST | `/student/assignments/{id}/check` | «Проверить»: прогон по тестам задания (stdio / unit / style). Без записи в `submissions` |
| POST | `/student/assignments/{id}/submit` | «Отправить»: тот же прогон + запись в `submissions` и `check_report` |

Тело запроса `POST /execution/run`:
```json
{ "language": "python | cpp | javascript", "source": "…", "stdin": "…" }
```

Тело ответа `check`:
```json
{
  "verdict": "accepted | wrong_answer | runtime_error | compilation_error | time_limit | memory_limit | rejected_by_policy | style_failed",
  "summary": { "passed": 3, "total": 5 },
  "tests": [
    { "id": 1, "passed": true,  "hidden": false, "time_ms": 12, "input": "2 3", "expected": "5", "actual": "5" },
    { "id": 2, "passed": false, "hidden": true,  "time_ms": 9 }
  ],
  "style": [ { "line": 4, "col": 1, "code": "E302", "message": "expected 2 blank lines" } ],
  "policy": { "ok": true, "violations": [] }
}
```
Для скрытых тестов поля `input` / `expected` / `actual` не возвращаются.

### 2.6. Студент 38.02.01 — конструктор документов (`require_student("38.02.01")`)

| Метод | Путь | Описание |
|---|---|---|
| GET | `/documents/templates` | Список типов документов и схема полей (для построения формы) |
| GET | `/documents/templates/{doc_type}` | Схема полей одного документа (обязательность, типы, подсказки) |
| POST | `/documents/validate` | «Проверить» без сохранения: `{doc_type, data}` → список ошибок с путями полей |
| GET | `/student/documents` | Мои документы (черновики и отправленные) |
| POST | `/student/documents` | Создать документ (черновик) |
| GET | `/student/documents/{id}` | Документ с последним отчётом проверки |
| PUT | `/student/documents/{id}` | Сохранить изменения |
| POST | `/student/documents/{id}/check` | «Проверить» и сохранить `last_check` |
| POST | `/student/documents/{id}/submit` | Отправить на проверку преподавателю (создаёт `submissions`) |
| DELETE | `/student/documents/{id}` | Удалить черновик |

Формат ошибки валидации (подсветка в редакторе):
```json
{
  "valid": false,
  "errors": [
    { "field": "rows[2].amount", "code": "ACT-01", "severity": "error",
      "message": "Количество × цена = 1500.00, указано 1400.00" }
  ]
}
```
`field` — путь, по которому фронтенд находит поле и подсвечивает его (`data-field="rows[2].amount"`).

---

## 3. Бизнес-правила и план валидации

### 3.1. Общая модель проверки (38.02.01)

```python
# services/validation/common.py
from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

TOL = Decimal("0.01")  # допуск на округление копеек

@dataclass(frozen=True)
class Issue:
    code: str                                  # например "INV-01"
    field: str                                 # путь к полю: "vat_amount", "rows[0].amount"
    message: str                               # текст для пользователя
    severity: Literal["error", "warning"] = "error"

def money(x) -> Decimal:
    """Все суммы — Decimal, округление до копеек, без float."""
    return Decimal(str(x)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

def eq(a: Decimal, b: Decimal) -> bool:
    return abs(a - b) <= TOL
```

Каждый валидатор — чистая функция `validate_<doc>(data: dict, today: date) -> list[Issue]`.
Реестр `registry.py` сопоставляет `doc_type` → функция. Pydantic-схема (`schemas/documents.py`) сначала проверяет типы и обязательность, затем вызывается бизнес-валидатор.

### 3.2. Бухгалтерский баланс (`balance.py`)

Форма: баланс с итоговыми строками 1600 (актив) и 1700 (пассив).

| Код | Правило | Формула / условие | Severity |
|---|---|---|---|
| BAL-01 | Все обязательные строки заполнены | Строки 1110, 1150, 1210, 1230, 1250, 1100, 1200, 1310, 1370, 1300, 1410, 1400, 1510, 1520, 1500, 1600, 1700 не `None` | error |
| BAL-02 | Итоги разделов актива | `1600 == 1100 + 1200` (±TOL) | error |
| BAL-03 | Итоги разделов пассива | `1700 == 1300 + 1400 + 1500` (±TOL) | error |
| BAL-04 | Актив = Пассив | `1600 == 1700` (±TOL) | error |
| BAL-05 | Валюта баланса не отрицательна | `1600 >= 0` и `1700 >= 0` | error |
| BAL-06 | Строки не отрицательны | Все строки актива `>= 0`. Исключение: 1370 (непокрытый убыток) может быть `< 0` | error |
| BAL-07 | Сверка по строке 1370 | Если `1370 < 0`, то это убыток — предупреждение, что убыток отражён в пассиве | warning |

Пример расчёта: `items_assets = {1110: 0, 1150: 120000, 1210: 80000, 1230: 15000, 1250: 45000}` → `1100 = 120000`, `1200 = 140000`, `1600 = 260000`. Если пассив 1700 = 250000 → BAL-04, сообщение «Актив 260000.00 ≠ пассив 250000.00, разница 10000.00».

### 3.3. Счёт-фактура (`invoice.py`)

| Код | Правило | Формула / условие | Severity |
|---|---|---|---|
| INV-01 | Сумма НДС | `vat == net × rate` (rate = 0.20; допустимо 0.10 и 0), ±TOL | error |
| INV-02 | Вариант «цена с НДС» | Если указана `gross_price`, то `vat == gross × 20/120` | warning |
| INV-03 | Всего к оплате | `total == net + vat` | error |
| INV-04 | ИНН поставщика | Только цифры; длина 10 (юрлицо) или 12 (ИП); контрольная сумма (см. 3.5) | error |
| INV-05 | КПП поставщика | Ровно 9 цифр для юрлица; для ИП КПП не заполняется | error |
| INV-06 | Дата документа | `doc_date <= today` | error |
| INV-07 | Сумма позиций | `Σ rows.net == net` | error |
| INV-08 | ИНН покупателя | Тот же формат, что INV-04 | warning |

### 3.4. Платёжное поручение (`payment_order.py`)

| Код | Правило | Формула / условие | Severity |
|---|---|---|---|
| PP-01 | Сумма прописью = сумме цифрами | `normalize(text) == normalize(amount_to_words(amount))` (см. 3.6) | error |
| PP-02 | ИНН плательщика и получателя | Длина и контрольная сумма (см. 3.5) | error |
| PP-03 | КПП плательщика и получателя | Ровно 9 цифр | error |
| PP-04 | КБК | Ровно 20 цифр; при нулях — предупреждение | error |
| PP-05 | Сумма | `amount > 0` | error |
| PP-06 | Дата | `doc_date <= today` | error |
| PP-07 | ОКТМО | 8 или 11 цифр | warning |

### 3.5. Контрольные цифры ИНН (`common.py`)

```python
def inn_is_valid(inn: str) -> bool:
    if not inn.isdigit():
        return False
    d = [int(c) for c in inn]
    if len(inn) == 10:  # юрлицо
        n10 = sum(c * k for c, k in zip(d[:9], [2, 4, 10, 3, 5, 9, 4, 6, 8])) % 11 % 10
        return n10 == d[9]
    if len(inn) == 12:  # ИП / физлицо
        n11 = sum(c * k for c, k in zip(d[:10], [7, 2, 4, 10, 3, 5, 9, 4, 6, 8])) % 11 % 10
        n12 = sum(c * k for c, k in zip(d[:11], [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8])) % 11 % 10
        return n11 == d[10] and n12 == d[11]
    return False
```
Проверочный пример: ИНН `7707083893` (ПАО «Сбербанк») — проходит.

Важно: заказчик указал «10 или 12 цифр» и «контрольные цифры». Контрольные цифры — отдельная ошибка (код `INN-CHECKSUM`), чтобы студент видел разницу между «формат неверный» и «опечатка».

### 3.6. Сумма прописью (`common.py`)

- Преобразование цифр в слова через `num2words(amount, lang="ru", to="currency", currency="RUB")` → например, «сто двадцать три рубля 45 копеек». Для точного сравнения собственный конвертер не нужен; библиотека покрывает падежи.
- `normalize(s)`: `lower()`, `ё → е`, удаление пунктуации, схлопывание пробелов, цифры копеек приводятся к виду «NN копеек» (или «00 копеек»).
- Сообщение об ошибке содержит эталонную строку: «Ожидалось: «…»».

### 3.7. Расчёт заработной платы (`payroll.py`)

| Код | Правило | Формула / условие | Severity |
|---|---|---|---|
| PAY-01 | НДФЛ | `ndfl == round((salary + bonus) × 0.13, 2)` (±TOL) | error |
| PAY-02 | Страховые взносы | `contrib == round((salary + bonus) × 0.302, 2)`; ставки — в конфиге | error |
| PAY-03 | К выплате | `to_pay == salary + bonus − ndfl` | error |
| PAY-04 | Удержания ≤ начислений | `Σ deductions ≤ salary + bonus` | error |
| PAY-05 | Неотрицательность | `salary >= 0`, `bonus >= 0`, `deductions >= 0` | error |
| PAY-06 | Взносы не удерживаются из зарплаты | Взносы — расход работодателя; если включены в `deductions` → ошибка | error |

Замечание для конфига: НДФЛ 13% — базовая ставка; с 2025 г. для доходов сверх 2,4 млн руб. в год применяется 15%. В задании 13% фиксировано. Ставки и порог — в `settings` (`NDFL_RATE`, `NDFL_THRESHOLD`, `INSURANCE_RATE`), чтобы их можно было обновить без правок кода. Ставку 0.302 заказчик указал как пример; значение вынесено в конфиг.

### 3.8. Акт выполненных работ (`act.py`)

| Код | Правило | Формула / условие | Severity |
|---|---|---|---|
| ACT-01 | Сумма позиции | `rows[i].amount == rows[i].qty × rows[i].price` (±TOL) | error |
| ACT-02 | Итого | `total == Σ rows[i].amount` | error |
| ACT-03 | Дата акта не позже даты подписи | `act_date <= signed_date` (если дата подписи задана; иначе `<= today`) | error |
| ACT-04 | Обязательные реквизиты | Исполнитель, заказчик, номер акта, ≥ 1 позиция | error |
| ACT-05 | Количество и цена положительны | `qty > 0`, `price >= 0` | error |

### 3.9. Сводка для фронтенда

Каждая ошибка → `field` → подсветка поля в форме (красная рамка + текст под полем). Итоговый блок: «Найдено ошибок: N. Предупреждений: M». Если ошибок нет — статус «Документ корректен».

---

## 4. Компилятор: интеграция с Piston (09.02.07)

### 4.1. Поддерживаемые языки

| Язык (`language`) | Piston `language` | Версия (по умолчанию) | Примечание |
|---|---|---|---|
| `python` | `python` | `3.12.*` | flake8 — отдельный шаг (см. 4.4) |
| `cpp` | `c++` | `10.2.0` (g++) | Стандарт `-std=c++17` через `compile args` |
| `javascript` | `javascript` | `18.15.0` (Node) | Скрипт в stdin / main.js |

Версии получаем из `GET {PISTON_URL}/runtimes` при старте и кэшируем. Конкретные версии — в конфиге.

### 4.2. Запрос к Piston (`POST {PISTON_URL}/execute`)

```json
{
  "language": "python",
  "version": "3.12.*",
  "files": [ { "name": "main.py", "content": "…код студента…" } ],
  "stdin": "2 3\n",
  "compile_timeout": 10000,
  "run_timeout": 5000,
  "run_memory_limit": 268435456
}
```

- `run_timeout = 5000` мс — лимит времени по ТЗ.
- `run_memory_limit = 256 MB` в байтах — лимит памяти по ТЗ. **Проверить при реализации**, что выбранный образ Piston поддерживает этот параметр; если нет — обеспечить лимит через cgroup в образе.
- Имя файла: `main.py` / `main.cpp` / `main.js`.

### 4.3. Разбор ответа

Ответ содержит `compile` (если язык компилируемый), `run` с полями `stdout`, `stderr`, `code`, `signal`, `output`, а также `message` и `status`.

| Ситуация | Признак | verdict |
|---|---|---|
| Ошибка компиляции | есть `compile`, `compile.code != 0` | `compilation_error` (вернуть `compile.stderr`) |
| Превышено время | `run.signal == "SIGKILL"` и `run.message`/`status` указывает на timeout | `time_limit` |
| Превышена память | `run.signal == "SIGKILL"` и признак memory limit | `memory_limit` |
| Падение во время выполнения | `run.code != 0` | `runtime_error` (вернуть `stderr`, обрезанный до 2 КБ) |
| Выполнено, вывод не совпал | `run.code == 0`, нормализованный stdout ≠ expected | `wrong_answer` |
| Все тесты пройдены | все `passed` | `accepted` |
| Нарушена политика | статическая проверка | `rejected_by_policy` (до обращения к Piston) |

Точное различение SIGKILL по времени и памяти уточняется по фактическим ответам образа на шаге 3; в коде это вынесено в отдельную функцию `classify_run()` с тестами.

### 4.4. Нормализация вывода и проверка стиля

- **Сравнение вывода (stdio):** `\r\n → \n`; у каждой строки удаляются пробелы справа; пустые строки в конце отбрасываются. Остальное сравнивается строго (регистр важен).
- **Unit-тесты:** заранее подготовленный harness (шаблон по языку) импортирует `solution` студента, прогоняет тесты из `assignment_tests.call_expr` / `expected_value` и печатает одну JSON-строку с результатами. Студенческий код выполняется один раз; вывод harness парсится. Для Python harness перехватывает `print` студента через `redirect_stdout`, чтобы не ломать JSON.
- **Стиль (только Python):** `flake8 --max-line-length=79` на временном файле в `tempdir`, таймаут 5 с. Вывод — список нарушений PEP8 (E/W/F-коды). Задание считается `style_failed`, если есть нарушения E/F-класса; W-класса — предупреждения.

### 4.5. Очерёдность и нагрузка

- Прогон тестов выполняется последовательно внутри одного запроса; параллелизм ограничен `asyncio.Semaphore(4)` для защиты Piston.
- Размер кода ≤ 64 KB; размер вывода ≤ 64 KB (обрезка с пометкой `truncated: true`).
- Все вызовы Piston — через `httpx.AsyncClient` с таймаутом `run_timeout + 5 с`.

### 4.6. Провайдер выполнения (абстракция)

```python
# services/execution/base.py
from typing import Protocol
from dataclasses import dataclass

@dataclass
class RunResult:
    stdout: str
    stderr: str
    exit_code: int | None
    signal: str | None
    compile_stderr: str | None
    time_ms: int | None

class ExecutionProvider(Protocol):
    async def run(self, language: str, source: str, stdin: str) -> RunResult: ...
```

Реализации: `PistonProvider` (основная), `Judge0Provider` (запасная, self-hosted, `language_id`: Python / C++ / JavaScript из `/languages`). Выбор — `EXECUTION_PROVIDER=piston|judge0` в настройках.

---

## 5. Безопасность (ограничения 09.02.07)

Слои защиты (важно: denylist обходим, поэтому главный барьер — изоляция песочницы):

1. **Статическая политика** (`security/static_check.py`), до запуска:
   - Python: запрет импортов `os`, `sys`, `subprocess`, `socket`, `shutil`, `ctypes`, `importlib`, `multiprocessing`, `pathlib`, `builtins`, `signal`, `resource`; запрет вызовов `eval`, `exec`, `compile`, `__import__`, `open` в режиме записи. Проверка через `ast`, а не regex.
   - C++: запрет `system(`, `popen(`, `fork(`, `exec*(`, `#include <unistd.h>`, `#include <sys/...>`, `asm`.
   - JavaScript: запрет `require(`, `child_process`, `process.`, `fs.`, `eval(`, `Function(`.
   - Нарушение → `rejected_by_policy` с указанием строки и правила. Код на Piston не отправляется.
2. **Изоляция Piston** (isolate): отдельный непривилегированный пользователь, ограничение файловой системы, по умолчанию без сети (проверить настройки образа).
3. **Лимиты:** время 5 с, память 256 MB, размер кода и вывода 64 KB, число одновременных запусков 4.
4. **Harness и служебные файлы** не показываются студенту; тесты с `is_hidden = true` возвращаются без входа и ожидаемого значения.
5. Логирование: в `submissions.check_report` сохраняются только результаты, не исходные системные пути.

---

## 6. Структура проекта

```
/                                  корень (Next.js — фронтенд)
├── docs/
│   └── ARCHITECTURE.md            этот документ
├── docker-compose.yml             db (PostgreSQL) + piston + api (FastAPI)
├── next.config.ts                 rewrites: /api/v1/* → BACKEND_URL/api/v1/*
├── src/
│   ├── app/
│   │   ├── page.tsx               главная: выбор роли (ШАГ 4)
│   │   ├── layout.tsx             общий layout + шапка с профилем
│   │   ├── select/[role]/page.tsx выбор профиля из списка
│   │   ├── teacher/
│   │   │   ├── layout.tsx         боковое меню преподавателя
│   │   │   ├── page.tsx           дашборд
│   │   │   ├── groups/            группы и студенты
│   │   │   ├── materials/         CRUD материалов, загрузка PDF/видео
│   │   │   ├── assignments/[id]/  условие, тесты, работы студентов, оценки
│   │   │   └── journal/[groupId]/ журнал: оценки и посещаемость
│   │   └── student/
│   │       ├── cs/                09.02.07: материалы, задания, компилятор (Monaco)
│   │       └── economics/         38.02.01: материалы, задания, конструктор документов
│   ├── components/
│   │   ├── ui/                    shadcn/ui
│   │   ├── code/CodeEditor.tsx    обёртка Monaco (шаг 5)
│   │   └── documents/             форма документа, подсветка ошибок (шаг 5)
│   └── lib/
│       ├── api.ts                 fetch-клиент + заголовок X-Profile-Id
│       └── profile.ts             работа с localStorage (роль, профиль)
│
└── backend/
    ├── Dockerfile
    ├── requirements.txt
    ├── alembic.ini
    ├── alembic/                   миграции
    ├── app/
    │   ├── main.py                FastAPI, CORS, роутеры, /api/v1/health
    │   ├── core/
    │   │   ├── config.py          pydantic-settings: DATABASE_URL, PISTON_URL, UPLOAD_DIR, ставки
    │   │   └── deps.py            get_db, get_profile, require_teacher, require_student
    │   ├── db/
    │   │   ├── base.py            DeclarativeBase
    │   │   └── session.py         engine, SessionLocal
    │   ├── models/                SQLAlchemy-модели (по сущностям из раздела 1)
    │   ├── schemas/               Pydantic v2 DTO
    │   ├── api/v1/
    │   │   ├── profiles.py
    │   │   ├── teacher/           groups.py, students.py, materials.py,
    │   │   │                      assignments.py, grading.py, journal.py
    │   │   ├── student/           materials.py, assignments.py, submissions.py,
    │   │   │                      documents.py, journal.py
    │   │   └── execution.py       POST /execution/run
    │   ├── services/
    │   │   ├── execution/         base.py, piston.py, judge0.py, runner.py,
    │   │   │                      classify.py, harness/{python,cpp,javascript}
    │   │   ├── lint/pep8.py       обёртка flake8
    │   │   ├── validation/        common.py, balance.py, invoice.py,
    │   │   │                      payment_order.py, payroll.py, act.py, registry.py
    │   │   └── storage.py         сохранение файлов в UPLOAD_DIR
    │   └── security/static_check.py
    └── tests/
        ├── test_validation_balance.py
        ├── test_validation_invoice.py
        ├── test_validation_payment_order.py
        ├── test_validation_payroll.py
        ├── test_validation_act.py
        ├── test_inn.py
        ├── test_static_check.py
        └── test_runner_with_fake_piston.py
```

---

## 7. Пошаговый план разработки

### ШАГ 1 — проектирование и настройка (выполнено этим документом)

- Схема БД (раздел 1), API (раздел 2), правила (раздел 3), интеграция компилятора (раздел 4), безопасность (раздел 5).
- Структура проекта, `backend/requirements.txt`, `backend/Dockerfile`, `docker-compose.yml`.
- `package.json` фронтенда не редактируется вручную: зависимости добавляются через `install_npm_packages` на шагах 4–5 (например, Monaco, lucide-react, shadcn CLI).

### ШАГ 2 — бэкенд: модели и преподаватель

**Статус: выполнено.** Реализовано: модели SQLAlchemy и миграция `alembic/versions` (11 таблиц, 8 ENUM-типов), Pydantic-схемы, все эндпоинты раздела 2.2 и 2.3. Дополнительно: `GET /teacher/students`, `GET /teacher/groups/{id}/journal/export`, `POST /teacher/assignments/{id}/tests/import`, `POST /teacher/assignments/{id}/dry-run` (реализован на шаге 3). Демо-данные: `python -m app.seed`.

### ШАГ 3 — бэкенд: студенты, компилятор, валидация

**Статус: выполнено.**

- **Компилятор (Piston):** `services/execution/piston.py` (выбор версии из `/runtimes`, лимиты `run_timeout`, `run_cpu_time`, `run_memory_limit`), `harness.py` (стенд юнит-тестов с меткой-nonce), `runner.py` (вердикты, отчёт без раскрытия скрытых тестов), `lint.py` (flake8 `--isolated`, код не исполняется).
- **Политика безопасности:** `security/static_check.py` — AST для Python, регулярные выражения для C++ и JavaScript; нарушение → `rejected_by_policy`, код на Piston не уходит.
- **Документы 38.02.01:** `services/validation/*` — общий модуль (Decimal, ИНН, КПП, КБК, сумма прописью), пять валидаторов, реестр, шаблоны форм.
- **Эндпоинты студента:** `/student/materials`, `/student/assignments/{id}` (+`check`, `submit`, `submissions`), `/student/submissions/{id}`, `/student/documents` (CRUD, `check`, `submit`), `/student/grades`, `/student/attendance`; `/execution/run` (только 09.02.07); `/documents/templates`, `/documents/validate` (только 38.02.01).
- **Коды ошибок валидации:** дополнительно к кодам из раздела 3 введены `*-REQ` для обязательных полей и `INN-CHECKSUM` для контрольных цифр ИНН. Ошибки отправки документа возвращаются с полем `details`.
- **Ограничения, которые важно знать:**
  - KPP не имеет контрольного алгоритма в официальных правилах, поэтому проверяется только формат (9 цифр).
  - Piston не выделяет нарушение памяти отдельным статусом; принудительное завершение (`SIGKILL`) трактуется как `memory_limit`.
  - Piston ограничивает объём вывода (статус `OL`), это отображается как `runtime_error` с пояснением.
  - Judge0 не реализован: интерфейс `ExecutionProvider` готов, но в проекте работает только Piston.
- **Тесты:** `pytest` — 113 тестов проходят, 3 пропущены (интеграционные тесты с живым Piston запускаются при доступном сервисе).

1. Настройка `core/config.py`, `db/session.py`, `main.py`, `/api/v1/health`.
2. Модели SQLAlchemy по разделу 1 + первая миграция Alembic.
3. Dependency `get_profile` (`X-Profile-Id`), `require_teacher`.
4. CRUD групп и студентов, импорт CSV.
5. CRUD материалов, загрузка PDF/видео-ссылок в `UPLOAD_DIR`.
6. Задания и тесты (`assignments`, `assignment_tests`), `PUT` тестов.
7. Журнал: матрица оценок, занятия, посещаемость, экспорт CSV.
8. Оценивание работ: `PUT /teacher/submissions/{id}/grade`.

**Критерий готовности:** OpenAPI `/docs` открывается, все эндпоинты раздела 2.3 отвечают, pytest для CRUD-сценариев зелёный.

### ШАГ 3 — бэкенд: студенты, компилятор, валидация

1. `security/static_check.py` + тесты (запрещённые импорты и вызовы).
2. `services/execution/piston.py` с `ExecutionProvider`; `classify.py`; тесты с фейковым Piston (`httpx.MockTransport`).
3. `runner.py`: stdio, unit (harness), style (flake8). Эндпоинты `/execution/run`, `/student/assignments/{id}/check|submit`.
4. `services/validation/*`: все пять документов по разделу 3 + `common.py` (ИНН, сумма прописью, Decimal).
5. Эндпоинты `/documents/*` (шаблоны, validate, CRUD, check, submit).
6. Эндпоинты журнала студента.
7. Прогон pytest для всех правил с граничными значениями (копейки, 0, отрицательные значения, ИНН 10/12).

**Критерий готовности:** для каждого правила есть тест «проходит» и тест «ловит ошибку»; компилятор возвращает verdict по всем сценариям раздела 4.3.

### ШАГ 4 — фронтенд: главная, layout, преподаватель

**Статус: выполнено.** Реализовано:

- **Главная и выбор роли:** три кнопки ролей → `/select/[role]` → выбор профиля из справочника (для студента — группа, затем фамилия). Профиль хранится в `localStorage`, фронтенд передаёт его заголовком `X-Profile-Id`.
- **Прокси к backend:** `next.config.ts` перенаправляет `/api/v1/*` на FastAPI (`BACKEND_URL`, по умолчанию `http://127.0.0.1:8000`). Браузер не обращается к backend напрямую.
- **Layout:** шапка с текущим профилем и «Сменить профиль», боковое меню по роли (на мобильных — горизонтальная полоса). Защита разделов `RoleGate` — разделение интерфейса, не безопасность.
- **Кабинет преподавателя:** дашборд; группы и студенты (создание, удаление, перевод, импорт CSV); материалы (фильтры, создание, редактирование, PDF, задание и тесты, dry-run эталона); работы студентов (фильтры, последняя попытка), проверка с оценкой и фидбеком; журнал (оценки, посещаемость, занятия, экспорт CSV).
- **UI:** компоненты в стиле shadcn/ui (`components/ui`), на базе `class-variance-authority`, `clsx`, `tailwind-merge`, иконок пока нет (`lucide-react` установлен, но не используется).
- **Кабинеты студентов** пока заглушки — наполняются на шаге 5.
- **Проверка:** `next typegen`, `tsc`, ESLint, `next build` (15 маршрутов) проходят. Через `next start` проверены прокси, все маршруты (HTTP 200), создание группы, multipart-импорт CSV и выгрузка журнала. Интерактивные сценарии в браузере не проверялись.

1. `src/lib/api.ts`, `src/lib/profile.ts`, `next.config.ts` (rewrites на backend).
2. Главная: три кнопки ролей (преподаватель / 09.02.07 / 38.02.01) → `select/[role]` → выбор профиля → кабинет.
3. Layout с боковым меню по роли и индикатором текущего профиля.
4. Кабинет преподавателя: группы и студенты, материалы (CRUD + загрузка), задания и тесты, работы студентов с оценкой и фидбеком, журнал с таблицей и посещаемостью.

**Критерий готовности:** `build_and_start` проходит; все страницы преподавателя открываются и работают с API.

### ШАГ 5 — фронтенд: студенты, Monaco, конструктор документов

**Статус: выполнено.** Реализовано:

- **Материалы студента:** `/student/cs` и `/student/economics` — список с фильтрами по типу; `/student/materials/[id]` — лекция в Markdown, видео-ссылка, скачивание PDF, переход к заданию. Видимость материалов определяет backend (специальность и группа).
- **Компилятор 09.02.07 (`/student/assignments/[id]`):** редактор Monaco (динамическая загрузка, без SSR), кнопки «Запустить» (с stdin, без сохранения), «Проверить» (тесты без сохранения попытки), «Отправить решение» (попытка сохраняется, открывается отчёт). Черновик кода хранится в `localStorage`. Справа: условие, открытые тесты, лимиты, статус и комментарий преподавателя. Скрытые тесты в интерфейсе не показываются.
- **Конструктор документов 38.02.01 (`/student/documents`, `/student/documents/[id]`):** форма строится из шаблона backend (поля, таблицы строк, даты, суммы). «Проверить» сохраняет черновик и подсвечивает поля: красный — ошибка, жёлтый — предупреждение, текст правила под полем. Панель результатов перечисляет замечания, клик прокручивает к полю. Если данные изменены после проверки, появляется предупреждение. Отправка блокируется сервером при ошибках (422 `DOCUMENT_INVALID`), ошибки снова подсвечиваются.
- **Задание на документ:** «Открыть конструктор» находит существующий черновик по заданию или создаёт новый с привязкой.
- **Отчёт попытки (`/student/submissions/[id]`):** отчёт проверки, код или ссылка на документ, оценка и комментарий преподавателя.
- **Журнал студента (`/student/journal`):** оценки по заданиям со статусами, средний балл в процентах, посещаемость с таблицей занятий.
- **Навигация студента:** пункты меню зависят от специальности (у 38.02.01 — «Конструктор документов»).

**Проверка:** TypeScript и ESLint чистые; `next build` собирает 11 страниц студента; логика путей формы (`lines.1110`, `items[0].net`) проверена отдельно. Сквозно через прокси проверены: создание черновика, проверка с кодами ошибок, отказ в отправке (422 с деталями), отправка исправленного документа (`accepted`), отказ политики для `import os`, HTTP 200 всех маршрутов.

**Не проверено:** выполнение кода через Piston (нужен запущенный контейнер) и интерактивная работа в браузере (Monaco, подсветка полей).

1. Кабинет студента 09.02.07: список материалов, страница задания, **Monaco Editor** (выбор языка Python / C++ / JavaScript), кнопки «Запустить» (stdin), «Проверить», «Отправить», панель результатов по тестам, вывод flake8.
2. Кабинет студента 38.02.01: список материалов и заданий, **конструктор документов** (форма по схеме `/documents/templates/{type}`), кнопка «Проверить» с подсветкой полей по `field`, сводка ошибок и предупреждений, сохранение черновика, отправка.
3. Журнал и посещаемость студента.

**Критерий готовности:** сценарии «код с ошибкой → подсветка», «код правильный → accepted», «ИНН 11 цифр → ошибка в поле», «Актив ≠ Пассив → ошибка в строке итога» воспроизводятся в UI.

---

## 8. Открытые риски и решения

| Риск | Решение |
|---|---|
| Публичный Piston недоступен без ключа | Self-hosted Piston в docker-compose; запасной Judge0 CE через интерфейс |
| Denylist можно обойти | Главный барьер — изоляция Piston; denylist — первый фильтр и UX-подсказка |
| Piston требует `privileged` и cgroup v2 | Указано в docker-compose; при отсутствии cgroup v2 — Judge0 |
| Ставки налогов меняются | Ставки в конфиге (`NDFL_RATE`, `NDFL_THRESHOLD`, `INSURANCE_RATE`) |
| Превью платформы рассчитано на Next.js | Бэкенд запускается через docker-compose; при необходимости — перенос в Route Handlers + Drizzle по той же схеме |
| Monaco Editor и тяжёлые зависимости | Ленивая загрузка Monaco через `next/dynamic` (ssr: false) |
