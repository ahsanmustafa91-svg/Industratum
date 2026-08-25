// Free, on-device speech: browser recognition (listening) and synthesis (speaking).
// No network, no AI credits. Works in Chrome/Edge/Android; iOS Safari support varies.

type RecognitionCtor = new () => any;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, RecognitionCtor | undefined>;
  return w["SpeechRecognition"] ?? w["webkitSpeechRecognition"] ?? null;
}

export const speechRecognitionSupported = () => getRecognitionCtor() !== null;

export const speechSynthesisSupported = () =>
  typeof window !== "undefined" && "speechSynthesis" in window;

export type ListenHandle = { stop: () => void; abort: () => void };

const normalizeTranscript = (text: string) => text.replace(/\s+/g, " ").trim();

/** Starts free on-device dictation. Calls onResult with the recognized text. */
export function listenOnce(
  lang: string,
  handlers: {
    onPartial?: (text: string) => void;
    onResult: (text: string) => void;
    onError: (message: string) => void;
    onEnd?: () => void;
  },
): ListenHandle {
  const Ctor = getRecognitionCtor();
  if (!Ctor) {
    handlers.onError("This browser cannot listen offline. Please type your question.");
    return { stop: () => {}, abort: () => {} };
  }
  const recognition = new Ctor();
  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 5;

  let finalText = "";
  let bestText = "";
  let gotSpeech = false;
  let aborted = false;
  let silenceTimer: number | null = null;

  const clearSilenceTimer = () => {
    if (silenceTimer !== null) window.clearTimeout(silenceTimer);
    silenceTimer = null;
  };

  const stopAfterSilence = () => {
    clearSilenceTimer();
    silenceTimer = window.setTimeout(() => {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    }, 1800);
  };

  recognition.onresult = (event: any) => {
    gotSpeech = true;
    const allParts: string[] = [];
    const finalParts: string[] = [];
    for (let i = 0; i < event.results.length; i += 1) {
      const result = event.results[i];
      const transcript = typeof result?.[0]?.transcript === "string" ? result[0].transcript : "";
      if (!transcript) continue;
      allParts.push(transcript);
      if (result.isFinal) finalParts.push(transcript);
    }
    const currentText = normalizeTranscript(allParts.join(" "));
    const currentFinal = normalizeTranscript(finalParts.join(" "));
    if (currentText) {
      bestText = currentText;
      handlers.onPartial?.(currentText);
    }
    if (currentFinal) finalText = currentFinal;
    stopAfterSilence();
  };
  recognition.onerror = (event: any) => {
    const code = event?.error as string | undefined;
    if (code === "aborted") return;
    if (code === "no-speech" && gotSpeech) return;
    handlers.onError(
      code === "not-allowed" || code === "service-not-allowed"
        ? "Microphone access is needed to ask by voice."
        : code === "no-speech"
          ? "I did not hear anything — please try again."
          : code === "language-not-supported"
            ? "This phone does not support that listening language. Try Urdu mode."
          : "Listening failed on this device. Please type your question.",
    );
  };
  recognition.onend = () => {
    clearSilenceTimer();
    handlers.onEnd?.();
    if (aborted) return;
    const text = normalizeTranscript(finalText || bestText);
    if (text) handlers.onResult(text);
  };

  try {
    recognition.start();
  } catch {
    handlers.onError("Could not start listening. Please try again.");
  }

  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        /* already stopped */
      }
    },
    abort: () => {
      aborted = true;
      clearSilenceTimer();
      try {
        recognition.abort();
      } catch {
        /* already stopped */
      }
    },
  };
}

/** Speaks text with the device's free built-in voice. */
export function speakOnDevice(text: string, lang: string, onEnd?: () => void) {
  if (!speechSynthesisSupported()) {
    onEnd?.();
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = 0.92;
  const voices = window.speechSynthesis.getVoices();
  const base = lang.split("-")[0];
  const match =
    voices.find((voice) => voice.lang === lang) ??
    voices.find((voice) => voice.lang.startsWith(base)) ??
    null;
  if (match) utterance.voice = match;
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
}

export function stopOnDeviceSpeech() {
  if (speechSynthesisSupported()) window.speechSynthesis.cancel();
}
