from decimal import Decimal
from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Настройки приложения: переменные окружения и файл backend/.env."""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "postgresql+psycopg://postgres:postgres@127.0.0.1:5432/app_db"
    cors_origins: str = "http://localhost:3000"
    upload_dir: Path = Path("data/uploads")
    max_upload_mb: int = 20

    # Выполнение кода (Piston, self-hosted)
    piston_url: str = "http://127.0.0.1:2000/api/v2"
    piston_timeout_s: float = 30.0
    piston_max_concurrency: int = 4
    run_timeout_ms: int = 5000
    run_memory_limit_mb: int = 256
    compile_timeout_ms: int = 10000
    max_code_bytes: int = 64 * 1024

    # Расчёт зарплаты (ставки вынесены в конфиг, см. docs/ARCHITECTURE.md, раздел 3.7)
    ndfl_rate: Decimal = Decimal("0.13")
    insurance_rate: Decimal = Decimal("0.302")

    @field_validator("database_url")
    @classmethod
    def _use_psycopg_driver(cls, value: str) -> str:
        # SQLAlchemy по умолчанию выбирает psycopg2, а у нас установлен psycopg (v3).
        if value.startswith("postgresql://"):
            return "postgresql+psycopg://" + value.removeprefix("postgresql://")
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
