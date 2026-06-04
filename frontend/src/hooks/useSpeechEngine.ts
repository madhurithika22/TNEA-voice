/**
 * useSpeechEngine.ts
 * ------------------
 * Robust custom React hook wrapping the Web Speech API for the
 * Psychometric Voice Mapping portal.
 *
 * Features
 * --------
 *  - Speech recognition (STT) via window.webkitSpeechRecognition
 *    → lang: 'en-IN' (handles Indian accents + Tanglish phonetics perfectly)
 *  - Text-to-speech (TTS) via window.speechSynthesis
 *    → Prefers 'en-IN' voice; falls back gracefully
 *    → Cancels prior audio before starting new utterance
 *    → Splits long text at sentence boundaries to avoid browser audio drops
 *  - Clean error states surfaced as human-readable toast strings
 */

import { useState, useRef, useCallback, useEffect } from "react";

// ── Types ──────────────────────────────────────────────────────────────────

export type SpeechError =
  | "not-allowed"
  | "no-speech"
  | "network"
  | "aborted"
  | "unsupported"
  | null;

export interface SpeechEngineState {
  isListening: boolean;
  isSpeaking: boolean;
  transcript: string;
  error: SpeechError;
  errorMessage: string | null;
  isSupported: boolean;
}

export interface SpeechEngineActions {
  startListening: () => void;
  stopListening: () => void;
  speak: (text: string, lang?: "en-IN" | "ta-IN") => void;
  cancelSpeech: () => void;
  clearTranscript: () => void;
}

export type UseSpeechEngineReturn = SpeechEngineState & SpeechEngineActions;

// ── Error message map ──────────────────────────────────────────────────────

const ERROR_MESSAGES: Record<string, string> = {
  "not-allowed":
    "Microphone access was blocked. Please allow mic permissions in your browser settings.",
  "no-speech": "No speech detected. Please try speaking again.",
  network: "Network error during recognition. Check your connection.",
  aborted: "Recording was stopped. Tap the mic to try again.",
  unsupported:
    "Your browser doesn't support voice input. Try Chrome or Edge.",
};

// ── Sentence splitter for TTS resilience ─────────────────────────────────

function splitIntoSentences(text: string): string[] {
  // Split on sentence-ending punctuation, keeping the delimiter
  const raw = text.match(/[^.!?।]+[.!?।]*/g) ?? [text];
  return raw.map((s) => s.trim()).filter(Boolean);
}

// ── Hook ──────────────────────────────────────────────────────────────────

export function useSpeechEngine(): UseSpeechEngineReturn {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<SpeechError>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const synthRef = useRef<SpeechSynthesis | null>(null);

  // ── Check API support ──────────────────────────────────────────────────
  const isSupported =
    typeof window !== "undefined" &&
    ("webkitSpeechRecognition" in window || "SpeechRecognition" in window);

  // ── Initialise SpeechSynthesis ref ────────────────────────────────────
  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      synthRef.current = window.speechSynthesis;
    }
    return () => {
      // Cleanup on unmount
      synthRef.current?.cancel();
      recognitionRef.current?.abort();
    };
  }, []);

  // ── setError helper ───────────────────────────────────────────────────
  const raiseError = useCallback((code: SpeechError) => {
    setError(code);
    setErrorMessage(code ? (ERROR_MESSAGES[code] ?? "An unknown error occurred.") : null);
  }, []);

  // ── Start Listening ───────────────────────────────────────────────────
  const startListening = useCallback(() => {
    if (!isSupported) {
      raiseError("unsupported");
      return;
    }

    // Abort any prior session
    recognitionRef.current?.abort();

    const SpeechRecognition =
      (window as any).webkitSpeechRecognition ||
      (window as any).SpeechRecognition;

    const recognition: SpeechRecognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.lang = "en-IN"; // Optimised for Indian accents + Tanglish

    recognition.onstart = () => {
      setIsListening(true);
      setError(null);
      setErrorMessage(null);
      setTranscript("");
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      const result = event.results[0]?.[0]?.transcript ?? "";
      setTranscript(result.trim());
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      const code = event.error as SpeechError;
      raiseError(code);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [isSupported, raiseError]);

  // ── Stop Listening ────────────────────────────────────────────────────
  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setIsListening(false);
  }, []);

  // ── Speak (TTS) ───────────────────────────────────────────────────────
  const speak = useCallback(
    (text: string, lang: "en-IN" | "ta-IN" = "en-IN") => {
      const synth = synthRef.current;
      if (!synth) return;

      // Cancel any currently playing audio
      synth.cancel();

      const sentences = splitIntoSentences(text);
      let index = 0;
      setIsSpeaking(true);

      const speakNext = () => {
        if (index >= sentences.length) {
          setIsSpeaking(false);
          return;
        }

        const utterance = new SpeechSynthesisUtterance(sentences[index]);
        utterance.lang = lang;
        utterance.rate = 0.92;
        utterance.pitch = 1.05;

        // Prefer a local Indian voice if available
        const voices = synth.getVoices();
        const preferred = voices.find(
          (v) => v.lang === lang || v.lang.startsWith("en-IN")
        );
        if (preferred) utterance.voice = preferred;

        utterance.onend = () => {
          index++;
          speakNext();
        };

        utterance.onerror = () => {
          index++;
          speakNext();
        };

        synth.speak(utterance);
      };

      // Some browsers need a tiny delay after cancel()
      setTimeout(speakNext, 80);
    },
    []
  );

  // ── Cancel Speech ─────────────────────────────────────────────────────
  const cancelSpeech = useCallback(() => {
    synthRef.current?.cancel();
    setIsSpeaking(false);
  }, []);

  // ── Clear Transcript ──────────────────────────────────────────────────
  const clearTranscript = useCallback(() => {
    setTranscript("");
  }, []);

  return {
    isListening,
    isSpeaking,
    transcript,
    error,
    errorMessage,
    isSupported,
    startListening,
    stopListening,
    speak,
    cancelSpeech,
    clearTranscript,
  };
}
