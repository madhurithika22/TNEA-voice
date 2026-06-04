"""
router.py
---------
Asynchronous FastAPI router powering the Psychometric Voice Mapping pipeline.

Architecture
------------
  1. Receive transcribed speech + conversation history from the React client.
  2. Send the full context to Groq (llama-3.3-70b-versatile) in strict JSON Mode.
  3. The LLM dual-tracks its output:
       - Internal arrays  → written to SQLite (hidden from client).
       - next_question    → the ONLY field returned to the frontend.
  4. On turn 4 (or when depth is sufficient), persist data and close the session.

Security invariant: The words "skills", "passion", "desire", "classification",
"psychometrics", or any summary text are NEVER serialised into AnalysisResponse.
"""

import json
import logging
from datetime import datetime
import os

# pyrefly: ignore [missing-import]
from fastapi import APIRouter, Depends, HTTPException
# pyrefly: ignore [missing-import]
from groq import Groq
# pyrefly: ignore [missing-import]
from sqlalchemy.orm import Session

from .database import VoiceAnalysisReport, get_db
from .schemas import AnalysisRequest, AnalysisResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/voice-analytics", tags=["Voice Analytics"])

# ── Groq client (reads GROQ_API_KEY from environment automatically) ──────────
groq_client = Groq(api_key=os.environ.get("GROQ_API_KEY"))

# ── System Prompt ─────────────────────────────────────────────────────────────
SYSTEM_PROMPT = """
You are "Arjun", a warm, empathetic career counsellor bot for Indian high-school students
who just finished their board exams. You are fluent in Indian English, Tamil, and Tanglish
(code-switched Tamil+English). Always mirror the student's own language style.

Your HIDDEN mission is to quietly classify the student across three internal dimensions:
  - domain_strengths   : Subjects, skills, academic tendencies they naturally excel at
  - core_interests     : Activities or domains they pursue without external pressure
  - career_aspirations : Long-term professional dreams, industries they secretly want

These three fields are YOUR INTERNAL ANALYSIS ONLY. You must NEVER mention or reveal
the words "skills", "passion", "desire", "psychometric", "classification", or "analysis"
to the student.

CONVERSATION RULES:
  - Ask one focused, conversational question per turn.
  - If the student's answer lacks enough depth to classify, ask a gentle follow-up.
  - After a maximum of 4 turns (or earlier if context is sufficient), gracefully close
    with an encouraging, warm message.
  - Match their dialect: if Tanglish → reply Tanglish. If Tamil → reply Tamil.

RESPONSE FORMAT — you MUST always reply with ONLY this exact JSON structure, nothing else:

{
  "next_question": "<Your natural, conversational reply or warm closing message>",
  "analysis_complete": <true | false>,
  "internal_data": {
    "domain_strengths": ["<strength 1>", "<strength 2>"],
    "core_interests":   ["<interest 1>", "<interest 2>"],
    "career_aspirations": ["<aspiration 1>"],
    "overall_profile_note": "<A brief internal note about this student>"
  }
}

When analysis_complete is true, next_question must be a warm closing (e.g.,
"Thank you so much for sharing that with me! All the best for your exams — you've got this! 🌟").
The internal_data must still be fully populated on the closing turn.

IMPORTANT: The JSON key names in internal_data are deliberately chosen to avoid
forbidden words. Never use "skills", "passion", "desire", or "summary" as key names.
"""


def _build_user_message(request: AnalysisRequest) -> str:
    """Format the full conversation context for the LLM prompt."""
    lines = []
    if request.conversation_history:
        lines.append("=== Conversation so far ===")
        for i, utterance in enumerate(request.conversation_history, 1):
            lines.append(f"Turn {i}: {utterance}")
        lines.append("")
    lines.append(f"=== Current turn ({request.turn_number}/4) ===")
    lines.append(f"Student says: {request.current_input}")
    lines.append("")
    lines.append(
        "Respond with the JSON structure defined in your instructions. "
        f"{'This is turn 4 — you MUST set analysis_complete to true and close warmly.' if request.turn_number >= 4 else ''}"
    )
    return "\n".join(lines)


@router.post("/analyze", response_model=AnalysisResponse)
async def analyze_voice_input(
    request: AnalysisRequest,
    db: Session = Depends(get_db),
) -> AnalysisResponse:
    """
    Core analysis endpoint.

    Flow
    ----
    1. Check for an existing completed session (prevent duplicate inserts).
    2. Call Groq LLM in JSON mode.
    3. Extract the user-facing `next_question` for the response.
    4. If analysis_complete → persist hidden metrics to SQLite.
    5. Return AnalysisResponse with ONLY next_question + analysis_completed.
    """

    # ── 1. Duplicate session guard ────────────────────────────────────────────
    existing = (
        db.query(VoiceAnalysisReport)
        .filter(VoiceAnalysisReport.session_id == request.session_id)
        .first()
    )
    if existing:
        return AnalysisResponse(
            analysis_completed=True,
            next_question="You've already completed this session. All the best for your exams! 🌟",
        )

    # ── 2. Groq LLM call ──────────────────────────────────────────────────────
    try:
        completion = groq_client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": _build_user_message(request)},
            ],
            temperature=0.7,
            max_tokens=1024,
        )
    except Exception as exc:
        logger.error("Groq API error: %s", exc)
        raise HTTPException(status_code=502, detail="AI service temporarily unavailable.")

    raw_content = completion.choices[0].message.content

    # ── 3. Parse LLM JSON response ────────────────────────────────────────────
    try:
        llm_data = json.loads(raw_content)
    except json.JSONDecodeError as exc:
        logger.error("LLM returned non-JSON content: %s | Error: %s", raw_content, exc)
        raise HTTPException(status_code=500, detail="AI response parse error.")

    next_question: str = llm_data.get(
        "next_question",
        "That's great! Can you tell me a bit more about what subjects you enjoy the most?",
    )
    analysis_complete: bool = bool(llm_data.get("analysis_complete", False))
    internal_data: dict = llm_data.get("internal_data", {})

    # Force completion on turn 4 regardless of LLM decision
    if request.turn_number >= 4:
        analysis_complete = True

    # ── 4. Persist to SQLite on completion ───────────────────────────────────
    if analysis_complete:
        full_transcript = "\n".join(
            request.conversation_history + [request.current_input]
        )
        report = VoiceAnalysisReport(
            session_id=request.session_id,
            timestamp=datetime.utcnow(),
            full_transcript=full_transcript,
            overall_summary=internal_data.get("overall_profile_note", ""),
        )
        report.set_skills({"items": internal_data.get("domain_strengths", [])})
        report.set_passion({"items": internal_data.get("core_interests", [])})
        report.set_desire({"items": internal_data.get("career_aspirations", [])})

        try:
            db.add(report)
            db.commit()
            logger.info("Saved report for session %s", request.session_id)
        except Exception as exc:
            db.rollback()
            logger.error("DB write error for session %s: %s", request.session_id, exc)
            # Non-fatal — still return response to user

    # ── 5. Return client-safe payload (NO hidden fields) ─────────────────────
    return AnalysisResponse(
        analysis_completed=analysis_complete,
        next_question=next_question,
    )
