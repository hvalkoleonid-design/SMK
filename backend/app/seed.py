"""Демо-данные: один преподаватель, две группы (по одной на специальность), студенты и задания.

Запуск: python -m app.seed. Идемпотентно: если группы уже есть, ничего не делает.
"""

from datetime import date

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models import Assignment, AssignmentTest, Group, Lesson, Material, User
from app.models.enums import CodeLanguage, DocType, MaterialKind, SpecialtyCode, TaskKind, UserRole

STUDENTS_IS = ["Смирнов Алексей Игоревич", "Кузнецова Анна Олеговна", "Попов Дмитрий Сергеевич"]
STUDENTS_ECON = ["Соколова Ольга Викторовна", "Морозов Иван Павлович", "Лебедева Екатерина Андреевна"]

LECTURE_TEXT = """# Введение в алгоритмы

Алгоритм — это конечная последовательность шагов, решающая задачу.

## Свойства алгоритма
- **Дискретность** — шаги выполняются по очереди.
- **Определённость** — каждый шаг однозначен.
- **Результативность** — алгоритм завершается результатом.
"""


def seed_demo(db) -> bool:  # type: ignore[no-untyped-def]
    if db.scalar(select(Group.id).limit(1)) is not None:
        return False

    teacher = User(role=UserRole.TEACHER, full_name="Иванова Мария Петровна")
    group_is = Group(name="ИС-21", specialty_code=SpecialtyCode.IS_09, course=2)
    group_econ = Group(name="ЭБ-21", specialty_code=SpecialtyCode.ECON_38, course=2)
    db.add_all([teacher, group_is, group_econ])
    db.flush()

    db.add_all(
        [
            User(role=UserRole.STUDENT, full_name=name, specialty_code=SpecialtyCode.IS_09, group_id=group_is.id)
            for name in STUDENTS_IS
        ]
        + [
            User(role=UserRole.STUDENT, full_name=name, specialty_code=SpecialtyCode.ECON_38, group_id=group_econ.id)
            for name in STUDENTS_ECON
        ]
    )

    lecture = Material(
        kind=MaterialKind.LECTURE,
        title="Введение в алгоритмы",
        description="Базовые понятия алгоритмизации",
        specialty_code=SpecialtyCode.IS_09,
        text_content=LECTURE_TEXT,
        created_by=teacher.id,
    )
    practice_is = Material(
        kind=MaterialKind.PRACTICE,
        title="Сумма двух чисел",
        description="Напишите программу, которая читает два целых числа и выводит их сумму.",
        specialty_code=SpecialtyCode.IS_09,
        created_by=teacher.id,
    )
    practice_econ = Material(
        kind=MaterialKind.PRACTICE,
        title="Бухгалтерский баланс",
        description="Составьте бухгалтерский баланс и проверьте его конструктором документов.",
        specialty_code=SpecialtyCode.ECON_38,
        created_by=teacher.id,
    )
    db.add_all([lecture, practice_is, practice_econ])
    db.flush()

    assignment_is = Assignment(
        material_id=practice_is.id,
        specialty_code=SpecialtyCode.IS_09,
        task_kind=TaskKind.STDIO,
        language=CodeLanguage.PYTHON,
        statement="Программа получает два целых числа в одной строке через пробел и выводит их сумму.",
        starter_code="a, b = map(int, input().split())\n# ваш код\n",
        max_score=100,
    )
    db.add(assignment_is)
    db.flush()
    db.add_all(
        [
            AssignmentTest(assignment_id=assignment_is.id, position=1, stdin="2 3\n", expected_output="5"),
            AssignmentTest(
                assignment_id=assignment_is.id,
                position=2,
                is_hidden=True,
                stdin="-1 1\n",
                expected_output="0",
            ),
        ]
    )

    db.add(
        Assignment(
            material_id=practice_econ.id,
            specialty_code=SpecialtyCode.ECON_38,
            task_kind=TaskKind.DOCUMENT,
            document_type=DocType.BALANCE,
            statement="Заполните бухгалтерский баланс: актив должен быть равен пассиву.",
            max_score=100,
        )
    )

    db.add(Lesson(group_id=group_is.id, lesson_date=date.today(), topic="Введение в алгоритмы"))
    db.commit()
    return True


if __name__ == "__main__":
    with SessionLocal() as session:
        created = seed_demo(session)
    print("seed: демо-данные созданы" if created else "seed: данные уже есть, пропуск")
