from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.errors import register_error_handlers
from app.db.session import engine
from app.services.execution.piston import get_piston_provider

app = FastAPI(
    title="LMS колледжа СМК — API",
    version="0.3.0",
    description=(
        "Бэкенд LMS. Авторизации нет: профиль передаётся заголовком X-Profile-Id. "
        "Компилятор — через self-hosted Piston, проверка документов — по правилам 38.02.01."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_error_handlers(app)
app.include_router(api_router, prefix="/api/v1")


@app.get("/api/v1/health", tags=["system"])
def health() -> JSONResponse:
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001 — health отдаёт причину для диагностики
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "db": "error", "detail": str(exc)[:200]},
        )
    piston = "ok" if get_piston_provider().ping() else "unavailable"
    return JSONResponse(content={"status": "ok", "db": "ok", "piston": piston})
