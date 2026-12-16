"""SQL storage. A visitor revision protects awards against concurrent writes."""

import os
import time
from pathlib import Path

from sqlalchemy import JSON, BigInteger, ForeignKey, String, create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.pool import StaticPool

ROOT = Path(__file__).resolve().parents[1]


class Base(DeclarativeBase):
    pass


class Visitor(Base):
    __tablename__ = "visitors"

    id: Mapped[int] = mapped_column(primary_key=True)
    account: Mapped[str | None] = mapped_column(String(254), unique=True)
    password: Mapped[str | None]
    profile: Mapped[dict] = mapped_column(JSON)
    current: Mapped[int | None]
    suspended: Mapped[int | None]
    revision: Mapped[int] = mapped_column(default=1)

    __mapper_args__ = {"version_id_col": revision, "version_id_generator": False}


class BrowserSession(Base):
    __tablename__ = "sessions"

    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    visitor_id: Mapped[int] = mapped_column(ForeignKey("visitors.id"), index=True)
    expires: Mapped[int] = mapped_column(BigInteger, index=True)


class Quest(Base):
    __tablename__ = "quests"

    id: Mapped[int] = mapped_column(primary_key=True)
    visitor_id: Mapped[int] = mapped_column(ForeignKey("visitors.id"), index=True)
    settings: Mapped[dict] = mapped_column(JSON)
    missions: Mapped[list[dict]] = mapped_column(JSON)
    started: Mapped[int] = mapped_column(BigInteger, default=lambda: int(time.time()))
    finished: Mapped[int | None] = mapped_column(BigInteger)


def database(url: str | None = None):
    url = url or os.getenv("GEM_DATABASE_URL")
    if not url:
        directory = ROOT / "data"
        directory.mkdir(exist_ok=True)
        url = f"sqlite:///{(directory / 'gem-quest.db').as_posix()}"
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    options = {}
    if url.startswith("sqlite"):
        options["connect_args"] = {"check_same_thread": False, "timeout": 10}
        if url.endswith(":memory:"):
            options["poolclass"] = StaticPool
    engine = create_engine(url, **options)
    Base.metadata.create_all(engine)
    return engine
