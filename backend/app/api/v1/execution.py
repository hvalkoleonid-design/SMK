"""Свободный запуск кода студента 09.02.07 («Запустить»). Ничего не сохраняется в БД."""

from typing import Any

from fastapi import APIRouter, Depends

from app.core.config import settings
from app.core.deps import ExecutionDep, require_student
from app.models.enums import SpecialtyCode
from app.schemas.execution import RunIn, RunOut
from app.services.execution.runner import run_single

router = APIRouter(
    prefix="/execution",
    tags=["student: compiler"],
    dependencies=[Depends(require_student(SpecialtyCode.IS_09))],
)


@router.post("/run", response_model=RunOut)
def run_code(payload: RunIn, provider: ExecutionDep) -> dict[str, Any]:
    return run_single(
        payload.language,
        payload.source_code,
        payload.stdin,
        provider,
        settings.run_timeout_ms,
        settings.run_memory_limit_mb,
    )
