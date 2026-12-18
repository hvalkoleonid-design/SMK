from pydantic import BaseModel, ConfigDict


class ORMModel(BaseModel):
    """Базовая схема ответа: умеет строиться из объектов SQLAlchemy."""

    model_config = ConfigDict(from_attributes=True)
