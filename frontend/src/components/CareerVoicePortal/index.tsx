/**
 * CareerVoicePortal/index.tsx
 * ----------------------------
 * Floating Action Button widget that opens a glassmorphic chat overlay.
 * Conducts a 4-turn psychometric voice interview via the FastAPI backend.
 *
 * Design decisions
 * ----------------
 *  - Fully isolated: all CSS classes are prefixed `.career-portal-*` / `.portal-*`
 *  - State machine approach: idle → listening → analyzing → (loop) → complete
 *  - TTS auto-plays every bot response
 *  - Completion hides mic controls and shows a green badge
 *  - session_id is a random UUID generated once per portal mount
 */

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useSpeechEngine } from "../../hooks/useSpeechEngine";
import "./styles.css";

// ── Types ────────────────────────────────────────────────────────────────────

interface Message {
  role: "bot" | "user";
  text: string;
  id: string;
}

interface AnalysisResponse {
  analysis_completed: boolean;
  next_question: string;
}

// ── Constants ────────────────────────────────────────────────────────────────

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";
const MAX_TURNS = 4;

const OPENING_MESSAGE =
  "Hey! 👋 Congrats on finishing your exams! I'm Arjun. " +
  "I'd love to have a quick chat about your interests — just be yourself and talk naturally. " +
  "So, what subject did you enjoy the most this year, and why?";

function generateSessionId(): string {
  return `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 9);
}

// ── SVG Icons (inline, no external dep) ─────────────────────────────────────

const MicIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" y1="19" x2="12" y2="22" />
    <line x1="8" y1="22" x2="16" y2="22" />
  </svg>
);

const StopIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
);

const SendIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={16} height={16}>
    <line x1="22" y1="2" x2="11" y2="13" />
    <polygon points="22 2 15 22 11 13 2 9 22 2" />
  </svg>
);

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" width={16} height={16}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" width={22} height={22}>
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const BotIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" width={18} height={18}>
    <path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7H3a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2M7.5 13a1.5 1.5 0 0 0 0 3 1.5 1.5 0 0 0 0-3m9 0a1.5 1.5 0 0 0 0 3 1.5 1.5 0 0 0 0-3M12 17a3 3 0 0 0 3 3H9a3 3 0 0 0 3-3Z" />
  </svg>
);

// ── Component ────────────────────────────────────────────────────────────────

const CareerVoicePortal: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [turnNumber, setTurnNumber] = useState(0);
  const [conversationHistory, setConversationHistory] = useState<string[]>([]);

  const sessionId = useRef<string>(generateSessionId());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const hasOpened = useRef(false);

  const {
    isListening,
    transcript,
    errorMessage,
    startListening,
    stopListening,
    speak,
    clearTranscript,
  } = useSpeechEngine();

  // ── Auto-scroll ──────────────────────────────────────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isAnalyzing]);

  // ── Fire opening message once ─────────────────────────────────────────────
  useEffect(() => {
    if (isOpen && !hasOpened.current) {
      hasOpened.current = true;
      const opening: Message = { role: "bot", text: OPENING_MESSAGE, id: uid() };
      setMessages([opening]);
      // Small delay so TTS voice loads
      setTimeout(() => speak(OPENING_MESSAGE), 400);
    }
  }, [isOpen, speak]);

  // ── Send transcript to backend ────────────────────────────────────────────
  const handleSubmit = useCallback(
    async (inputText: string) => {
      if (!inputText.trim() || isAnalyzing || isComplete) return;

      const userText = inputText.trim();
      const nextTurn = turnNumber + 1;

      // Append user message
      setMessages((prev) => [
        ...prev,
        { role: "user", text: userText, id: uid() },
      ]);
      setTurnNumber(nextTurn);
      setIsAnalyzing(true);
      clearTranscript();

      // Build history for backend
      const updatedHistory = [...conversationHistory, userText];

      try {
        const res = await fetch(`${API_BASE}/api/voice-analytics/analyze`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            session_id: sessionId.current,
            current_input: userText,
            conversation_history: conversationHistory,
            turn_number: nextTurn,
          }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const data: AnalysisResponse = await res.json();

        // Append bot response
        setMessages((prev) => [
          ...prev,
          { role: "bot", text: data.next_question, id: uid() },
        ]);

        // Speak response
        speak(data.next_question);

        // Update history
        setConversationHistory(updatedHistory);

        if (data.analysis_completed || nextTurn >= MAX_TURNS) {
          setIsComplete(true);
        }
      } catch (err) {
        console.error("API error:", err);
        const errMsg =
          "Sorry, I had a little trouble connecting. Can you try again?";
        setMessages((prev) => [
          ...prev,
          { role: "bot", text: errMsg, id: uid() },
        ]);
        speak(errMsg);
        // Roll back turn count on error
        setTurnNumber(nextTurn - 1);
      } finally {
        setIsAnalyzing(false);
      }
    },
    [
      isAnalyzing,
      isComplete,
      turnNumber,
      conversationHistory,
      clearTranscript,
      speak,
    ]
  );

  // ── Mic toggle ────────────────────────────────────────────────────────────
  const handleMicToggle = () => {
    if (isListening) {
      stopListening();
      if (transcript.trim()) {
        handleSubmit(transcript);
      }
    } else {
      startListening();
    }
  };

  // ── Send button (uses current transcript) ────────────────────────────────
  const handleSend = () => {
    if (transcript.trim()) {
      if (isListening) stopListening();
      handleSubmit(transcript);
    }
  };

  const canSend = !isAnalyzing && !isComplete && !!transcript.trim();
  const canListen = !isAnalyzing && !isComplete;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="career-portal-root">
      {/* ── Chat Window ─────────────────────────────────────────────── */}
      {isOpen && (
        <div className="career-portal-window" role="dialog" aria-label="Career Counsellor Chat">

          {/* Header */}
          <div className="portal-header">
            <div className="portal-header-avatar">
              <BotIcon />
            </div>
            <div className="portal-header-info">
              <div className="portal-header-name">Arjun · Career Guide</div>
              <div className="portal-header-status">
                {isComplete
                  ? "✓ Assessment complete"
                  : isListening
                    ? "🎙 Listening…"
                    : isAnalyzing
                      ? "Thinking…"
                      : `Turn ${Math.min(turnNumber, MAX_TURNS)} / ${MAX_TURNS}`}
              </div>
            </div>
            <button
              className="portal-header-close"
              onClick={() => setIsOpen(false)}
              aria-label="Close chat"
            >
              <CloseIcon />
            </button>
          </div>

          {/* Messages */}
          <div className="portal-messages" role="log" aria-live="polite">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`portal-message portal-message--${msg.role}`}
              >
                <span className="portal-message-label">
                  {msg.role === "bot" ? "Arjun" : "You"}
                </span>
                <div className="portal-bubble">{msg.text}</div>
              </div>
            ))}

            {/* Typing loader */}
            {isAnalyzing && (
              <div className="portal-loader" aria-label="Arjun is thinking">
                <div className="portal-loader-dot" />
                <div className="portal-loader-dot" />
                <div className="portal-loader-dot" />
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Soundwave — shown while recording */}
          {isListening && (
            <div className="portal-soundwave" aria-hidden="true">
              {Array.from({ length: 11 }).map((_, i) => (
                <div key={i} className="portal-soundwave-bar" />
              ))}
              <span className="portal-soundwave-label">Recording…</span>
            </div>
          )}

          {/* Controls — hidden on completion */}
          {!isComplete && (
            <div className="portal-controls">
              {/* Transcript preview */}
              {transcript && !isListening && (
                <div className="portal-transcript-preview">
                  "{transcript}"
                </div>
              )}

              {/* Error toast */}
              {errorMessage && (
                <div className="portal-error-toast" role="alert">
                  {errorMessage}
                </div>
              )}

              <div className="portal-controls-row">
                {/* Microphone button */}
                <button
                  className={`portal-mic-btn ${isListening
                    ? "portal-mic-btn--recording"
                    : "portal-mic-btn--idle"
                    }`}
                  onClick={handleMicToggle}
                  disabled={!canListen && !isListening}
                  aria-label={isListening ? "Stop recording" : "Start recording"}
                  title={isListening ? "Tap to stop" : "Tap to speak"}
                >
                  {isListening ? <StopIcon /> : <MicIcon />}

                  {/* Turn counter pill */}
                  {!isListening && turnNumber < MAX_TURNS && (
                    <span className="portal-turn-pill">
                      {MAX_TURNS - turnNumber}
                    </span>
                  )}
                </button>

                {/* Send button */}
                <button
                  className="portal-send-btn"
                  onClick={handleSend}
                  disabled={!canSend}
                  aria-label="Send transcribed message"
                >
                  <SendIcon /> Send
                </button>
              </div>

              <div className="portal-transcript-preview" style={{ textAlign: "center", fontSize: "11px" }}>
                {isListening
                  ? "Speak now — tap stop or send when done"
                  : "Tap 🎙 to speak, or stop & send"}
              </div>
            </div>
          )}

          {/* Completion badge */}
          {isComplete && (
            <div className="portal-complete-badge" role="status">
              <div className="portal-complete-icon">
                <CheckIcon />
              </div>
              <span className="portal-complete-text">Assessment Finished ✓</span>
            </div>
          )}
        </div>
      )}

      {/* ── FAB ──────────────────────────────────────────────────── */}
      <button
        className="career-portal-fab"
        onClick={() => setIsOpen((v) => !v)}
        aria-label={isOpen ? "Close career counsellor" : "Open career counsellor"}
        aria-expanded={isOpen}
      >
        {isOpen ? (
          <CloseIcon />
        ) : (
          /* Mic icon with optional green dot on complete */
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ width: 24, height: 24, color: "#fff" }}>
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" y1="19" x2="12" y2="22" />
            <line x1="8" y1="22" x2="16" y2="22" />
            {isComplete && (
              <circle cx="19" cy="5" r="4" fill="#34d399" stroke="none" />
            )}
          </svg>
        )}
      </button>
    </div>
  );
};

export default CareerVoicePortal;
