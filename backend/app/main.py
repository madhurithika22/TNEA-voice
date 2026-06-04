"""
main.py
-------
FastAPI application entry point for the Psychometric Voice Mapping service.

Start server:
    uvicorn app.main:app --reload --port 8000

Environment variables required:
    GROQ_API_KEY  — your Groq API key (https://console.groq.com)
"""

import logging
from pathlib import Path

from dotenv import load_dotenv

# Load .env from the backend/ directory (one level above app/)
load_dotenv(dotenv_path=Path(__file__).resolve().parent.parent / ".env")

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import init_db
from .router import router

# ── Logging ───────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)

# ── App Factory ───────────────────────────────────────────────────────────────
app = FastAPI(
    title="Psychometric Voice Mapping API",
    description=(
        "Backend engine for the Career Voice Portal. "
        "Processes student voice transcripts via Groq LLM and stores "
        "hidden psychometric profiles in SQLite."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# ── CORS (development: allow all origins) ────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # Tighten to specific origins in production
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Database bootstrap ────────────────────────────────────────────────────────
@app.on_event("startup")
def on_startup():
    logger.info("Initialising database tables…")
    init_db()
    logger.info("Database ready.")

# ── Router ────────────────────────────────────────────────────────────────────
app.include_router(router)

# ── Health check ─────────────────────────────────────────────────────────────
@app.get("/health", tags=["Meta"])
def health():
    return {"status": "ok", "service": "psychometric-voice-mapping"}
