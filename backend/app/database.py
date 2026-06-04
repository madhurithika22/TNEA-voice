"""
database.py
-----------
SQLAlchemy engine + session factory for the Psychometric Voice Mapping system.
Uses a local SQLite file (voice_analytics.db) for zero-dependency portability.
"""

import json
from datetime import datetime

from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# ── Engine ──────────────────────────────────────────────────────────────────
DATABASE_URL = "sqlite:///./voice_analytics.db"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},  # Required for SQLite + threading
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


# ── ORM Model ────────────────────────────────────────────────────────────────
class VoiceAnalysisReport(Base):
    """
    Stores the fully-resolved psychometric profile for one session.
    JSON columns (skills / passion / desire) are stored as serialized strings.
    The frontend NEVER sees these columns — they are backend-only.
    """

    __tablename__ = "voice_analysis_reports"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(64), unique=True, index=True, nullable=False)
    timestamp = Column(DateTime, default=datetime.utcnow, nullable=False)
    full_transcript = Column(Text, nullable=False)

    # Hidden psychometric fields — never exposed via API response
    skills_classification = Column(Text, nullable=True)   # JSON string
    passion_classification = Column(Text, nullable=True)  # JSON string
    desire_classification = Column(Text, nullable=True)   # JSON string
    overall_summary = Column(Text, nullable=True)

    def set_skills(self, data: dict):
        self.skills_classification = json.dumps(data)

    def set_passion(self, data: dict):
        self.passion_classification = json.dumps(data)

    def set_desire(self, data: dict):
        self.desire_classification = json.dumps(data)

    def get_skills(self) -> dict:
        return json.loads(self.skills_classification) if self.skills_classification else {}

    def get_passion(self) -> dict:
        return json.loads(self.passion_classification) if self.passion_classification else {}

    def get_desire(self) -> dict:
        return json.loads(self.desire_classification) if self.desire_classification else {}


# ── Table Initializer ────────────────────────────────────────────────────────
def init_db():
    """Create all tables if they do not already exist."""
    Base.metadata.create_all(bind=engine)


# ── Dependency Injector (FastAPI-compatible) ──────────────────────────────────
def get_db():
    """
    Thread-safe SQLAlchemy session generator.
    Usage in FastAPI route: `db: Session = Depends(get_db)`
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
