"use client";

import { forwardRef, useEffect, useRef, useState, type TextareaHTMLAttributes } from "react";
import { Icon } from "./icons";
import { MathPreview } from "./math-text";
import { clipboardMarkdown } from "./clipboard-markdown";

type SpeechRecognitionResultLike = {
  isFinal?: boolean;
  0?: { transcript: string };
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((event: { resultIndex?: number; results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

type DictatableTextareaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  dictationLabel?: string;
};

let activeRecognition: SpeechRecognitionLike | null = null;

function appendTranscript(value: string, transcript: string) {
  const clean = transcript.trim();
  if (!clean) return value;
  if (!value) return clean;
  return `${value}${/\s$/.test(value) ? "" : " "}${clean}`;
}

function dictationErrorMessage(error: string) {
  if (error === "not-allowed" || error === "service-not-allowed") return "Permite el uso del micrófono para dictar.";
  if (error === "audio-capture") return "No se encontró un micrófono disponible.";
  if (error === "network") return "El dictado de Chrome no pudo conectarse. Inténtalo de nuevo.";
  if (error === "no-speech") return "No se escuchó voz. Pulsa el micrófono e inténtalo otra vez.";
  return "No se pudo reconocer el dictado. Inténtalo de nuevo.";
}

export const DictatableTextarea = forwardRef<HTMLTextAreaElement, DictatableTextareaProps>(function DictatableTextarea({
  value,
  onValueChange,
  dictationLabel = "Dictar texto",
  disabled,
  ...textareaProps
}, forwardedRef) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const valueRef = useRef(value);
  const onValueChangeRef = useRef(onValueChange);

  useEffect(() => { valueRef.current = value; }, [value]);
  useEffect(() => { onValueChangeRef.current = onValueChange; }, [onValueChange]);
  useEffect(() => () => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    recognition.onend = null;
    recognition.abort();
    if (activeRecognition === recognition) activeRecognition = null;
    recognitionRef.current = null;
  }, []);

  const toggleDictation = () => {
    const current = recognitionRef.current;
    if (current) {
      current.stop();
      return;
    }

    const speechWindow = window as SpeechRecognitionWindow;
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setError("El dictado no está disponible en este navegador. Usa Chrome o Edge.");
      return;
    }

    activeRecognition?.abort();
    const recognition = new Recognition();
    recognition.lang = navigator.language || "es-MX";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => {
      setError("");
      setListening(true);
    };
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .slice(event.resultIndex ?? 0)
        .filter((result) => result.isFinal !== false)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (!transcript) return;
      const nextValue = appendTranscript(valueRef.current, transcript);
      valueRef.current = nextValue;
      onValueChangeRef.current(nextValue);
    };
    recognition.onerror = (event) => {
      if (event.error !== "aborted") setError(dictationErrorMessage(event.error));
    };
    recognition.onend = () => {
      if (activeRecognition === recognition) activeRecognition = null;
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      setListening(false);
    };
    recognitionRef.current = recognition;
    activeRecognition = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      if (activeRecognition === recognition) activeRecognition = null;
      setListening(false);
      setError("El micrófono está ocupado. Inténtalo de nuevo.");
    }
  };

  return (
    <div className="dictatable-field">
      <div className="dictatable-textarea">
        <textarea
          {...textareaProps}
          aria-label={textareaProps["aria-label"] ?? dictationLabel.replace(/^Dictar\s+/i, "")}
          ref={forwardedRef}
          value={value}
          disabled={disabled}
          onChange={(event) => onValueChange(event.target.value)}
          onPaste={(event) => {
            textareaProps.onPaste?.(event);
            if (event.defaultPrevented) return;
            const converted = clipboardMarkdown(event.clipboardData.getData("text/html"), event.clipboardData.getData("text/plain"), event.currentTarget.ownerDocument);
            if (converted === null) return;
            const field = event.currentTarget;
            const start = field.selectionStart;
            const end = field.selectionEnd;
            const available = field.maxLength < 0 ? converted.length : Math.max(0, field.maxLength - (field.value.length - end + start));
            const insertion = converted.slice(0, available);
            event.preventDefault();
            onValueChange(field.value.slice(0, start) + insertion + field.value.slice(end));
            requestAnimationFrame(() => { if (field.isConnected) field.setSelectionRange(start + insertion.length, start + insertion.length); });
          }}
        />
        <button
          className={listening ? "is-listening" : ""}
          type="button"
          onClick={toggleDictation}
          disabled={disabled}
          aria-label={listening ? "Detener dictado" : dictationLabel}
          title={listening ? "Detener dictado" : dictationLabel}
        >
          <Icon name="mic" size={14} />
        </button>
      </div>
      {error && <small className="dictation-error" role="alert">{error}</small>}
      <MathPreview text={value} />
    </div>
  );
});
