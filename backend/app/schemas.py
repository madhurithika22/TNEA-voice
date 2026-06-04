"""
schemas.py
----------
Pydantic v2 request / response contracts for the voice analytics pipeline.

SECURITY CONTRACT:
  AnalysisResponse intentionally omits ALL psychometric fields.
  Only `analysis_completed` and `next_question` are ever serialised to JSON
  and returned to the client. Skills / Passion / Desire never leave the server.
"""

from typing import List
from pydantic import BaseModel, Field


# ── Inbound ──────────────────────────────────────────────────────────────────

class AnalysisRequest(BaseModel):
    """
    Payload the React frontend sends on every voice turn.

    Fields
    ------
    session_id          : UUID-style string that persists across the 4 turns.
    current_input       : The transcribed speech text from the current turn.
    conversation_history: Ordered list of all prior user utterances (oldest first).
    turn_number         : Which conversational turn this is (1-indexed, max 4).
    """

    session_id: str = Field(
        ...,
        min_length=8,
        max_length=64,
        description="Unique session identifier",
    )
    current_input: str = Field(
        ...,
        min_length=1,
        max_length=2000,
        description="Transcribed speech from the current turn",
    )
    conversation_history: List[str] = Field(
        default_factory=list,
        description="All previous user utterances, oldest first",
    )
    turn_number: int = Field(
        default=1,
        ge=1,
        le=4,
        description="Current turn index (1–4)",
    )


# ── Outbound ─────────────────────────────────────────────────────────────────

class AnalysisResponse(BaseModel):
    """
    The ONLY data structure sent back to the frontend.

    Deliberately minimal — psychometric classifications are NEVER included.

    Fields
    ------
    analysis_completed : True when the backend has saved metrics and the
                         conversation should close.
    next_question      : The bot's next conversational message (or warm
                         closing when analysis_completed is True).
    """

    analysis_completed: bool = Field(
        default=False,
        description="Signal to UI to hide mic controls and show completion badge",
    )
    next_question: str = Field(
        ...,
        description="Natural, empathetic bot response for the user to hear/read",
    )
