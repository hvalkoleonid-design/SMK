from fastapi import APIRouter, Depends

from app.api.v1 import documents, execution, public
from app.api.v1.student import assignments as student_assignments
from app.api.v1.student import documents as student_documents
from app.api.v1.student import journal as student_journal
from app.api.v1.student import materials as student_materials
from app.api.v1.teacher import assignments, grading, groups, journal, materials, students
from app.core.deps import require_student, require_teacher

api_router = APIRouter()
api_router.include_router(public.router)

# Все эндпоинты /teacher/* требуют роль «преподаватель».
teacher_router = APIRouter(prefix="/teacher", dependencies=[Depends(require_teacher)])
for module in (groups, students, materials, assignments, grading, journal):
    teacher_router.include_router(module.router)
api_router.include_router(teacher_router)

# Все эндпоинты /student/* требуют роль «студент»; специальность проверяется в самих эндпоинтах.
student_router = APIRouter(prefix="/student", dependencies=[Depends(require_student())])
for module in (student_materials, student_assignments, student_documents, student_journal):
    student_router.include_router(module.router)
api_router.include_router(student_router)

# Компилятор — только 09.02.07; конструктор документов — только 38.02.01 (проверяется в роутерах).
api_router.include_router(execution.router)
api_router.include_router(documents.router)
