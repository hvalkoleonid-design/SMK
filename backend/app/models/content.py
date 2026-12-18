from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.models.enums import (
    CodeLanguage,
    CodeLanguageType,
    DocType,
    DocTypeType,
    MaterialKind,
    MaterialKindType,
    SpecialtyCode,
    SpecialtyType,
    TaskKind,
    TaskKindType,
)
from app.models.people import Group


class Material(Base, TimestampMixin):
    """Лекции, видео и практические материалы. Практика может иметь задание (Assignment)."""

    __tablename__ = "materials"
    __table_args__ = (
        CheckConstraint("kind <> 'video' OR video_url IS NOT NULL", name="materials_video_url"),
        CheckConstraint(
            "kind <> 'lecture' OR text_content IS NOT NULL OR file_path IS NOT NULL",
            name="materials_lecture_body",
        ),
        Index("ix_materials_spec_group", "specialty_code", "group_id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    kind: Mapped[MaterialKind] = mapped_column(MaterialKindType)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    specialty_code: Mapped[SpecialtyCode] = mapped_column(SpecialtyType)
    group_id: Mapped[int | None] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"))
    text_content: Mapped[str | None] = mapped_column(Text)
    file_path: Mapped[str | None] = mapped_column(String(500))
    file_name: Mapped[str | None] = mapped_column(String(255))
    mime_type: Mapped[str | None] = mapped_column(String(100))
    video_url: Mapped[str | None] = mapped_column(String(500))
    is_published: Mapped[bool] = mapped_column(Boolean, default=True, server_default=true())
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    group: Mapped[Group | None] = relationship()
    assignment: Mapped["Assignment | None"] = relationship(
        back_populates="material", uselist=False, cascade="all, delete-orphan", passive_deletes=True
    )

    @property
    def has_file(self) -> bool:
        return self.file_path is not None

    @property
    def assignment_id(self) -> int | None:
        return self.assignment.id if self.assignment else None


class Assignment(Base, TimestampMixin):
    __tablename__ = "assignments"
    __table_args__ = (
        CheckConstraint(
            "specialty_code <> '09.02.07' OR (task_kind IN ('stdio','unit','style') AND language IS NOT NULL)",
            name="assignments_code_lang",
        ),
        CheckConstraint(
            "specialty_code <> '38.02.01' OR (task_kind = 'document' AND document_type IS NOT NULL)",
            name="assignments_doc_type",
        ),
        CheckConstraint("max_score > 0", name="assignments_max_score"),
        Index("ix_assignments_spec", "specialty_code"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    material_id: Mapped[int] = mapped_column(ForeignKey("materials.id", ondelete="CASCADE"), unique=True)
    specialty_code: Mapped[SpecialtyCode] = mapped_column(SpecialtyType)
    task_kind: Mapped[TaskKind] = mapped_column(TaskKindType)
    language: Mapped[CodeLanguage | None] = mapped_column(CodeLanguageType, nullable=True)
    statement: Mapped[str] = mapped_column(Text)
    starter_code: Mapped[str | None] = mapped_column(Text)
    document_type: Mapped[DocType | None] = mapped_column(DocTypeType, nullable=True)
    max_score: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("100"), server_default="100")
    time_limit_ms: Mapped[int] = mapped_column(Integer, default=5000, server_default="5000")
    memory_limit_mb: Mapped[int] = mapped_column(Integer, default=256, server_default="256")
    deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    material: Mapped[Material] = relationship(back_populates="assignment")
    tests: Mapped[list["AssignmentTest"]] = relationship(
        back_populates="assignment",
        order_by="AssignmentTest.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


class AssignmentTest(Base):
    __tablename__ = "assignment_tests"
    __table_args__ = (UniqueConstraint("assignment_id", "position", name="uq_assignment_tests_position"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("assignments.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    is_hidden: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    weight: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("1"), server_default="1")
    stdin: Mapped[str | None] = mapped_column(Text)
    expected_output: Mapped[str | None] = mapped_column(Text)
    call_expr: Mapped[str | None] = mapped_column(String(500))
    expected_value: Mapped[str | None] = mapped_column(Text)

    assignment: Mapped[Assignment] = relationship(back_populates="tests")
