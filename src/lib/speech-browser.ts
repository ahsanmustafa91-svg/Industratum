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
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 3;

  let finalText = "";
  recognition.onresult = (event: any) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (result.isFinal) finalText += result[0].transcript;
      else interim += result[0].transcript;
    }
    if (interim) handlers.onPartial?.(interim);
  };
  recognition.onerror = (event: any) => {
    const code = event?.error as string | undefined;
    handlers.onError(
      code === "not-allowed" || code === "service-not-allowed"
        ? "Microphone access is needed to ask by voice."
        : code === "no-speech"
          ? "I did not hear anything — please try again."
          : "Listening failed on this device. Please type your question.",
    );
  };
  recognition.onend = () => {
    handlers.onEnd?.();
    const text = finalText.trim();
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
