import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Send, Square, Volume2, VolumeX, WifiOff, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { startRecording, type VoiceRecorder } from "@/lib/audio-wav";
import { answerOffline } from "@/lib/offline-brain";
import {
  listenOnce,
  speakOnDevice,
  speechRecognitionSupported,
  stopOnDeviceSpeech,
  type ListenHandle,
} from "@/lib/speech-browser";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/assistant")({
  head: () => ({
    meta: [
      { title: "Kisan Dost — free voice adviser" },
      {
        name: "description",
        content:
          "Kisan Dost answers farming questions by voice in Sindhi, Saraiki, Urdu, Punjabi or English and speaks the reply back — free, offline, no credits needed.",
      },
      { property: "og:title", content: "Kisan Dost — free voice adviser" },
      {
        property: "og:description",
        content: "Free offline voice agronomy advice for Pakistani farmers in Sindhi, Saraiki, Urdu and Punjabi.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),

  component: AssistantPage,
});

type Turn = { role: "user" | "assistant"; content: string };
type Mode = "free" | "cloud";

const LANGUAGES = [
  { code: "ur-PK", label: "اردو" },
  { code: "ur-PK", label: "سنڌي" },
  { code: "pa-PK", label: "پنجابی" },
  { code: "en-US", label: "English" },
];

const DISPLAY_LANG_BY_LABEL: Record<string, string> = {
  سنڌي: "sd-PK",
  اردو: "ur-PK",
  پنجابی: "pa-PK",
  English: "en-US",
};

const isRtl = (text: string) => /[\u0600-\u06FF\u0750-\u077F]/.test(text);

/** Splits an answer into readable lines and strips markdown noise. */
function formatAnswer(text: string) {
  return text
    .replace(/[*#_`>]/g, "")
    .split(/\n+|(?<=[۔؟!?])\s+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function AssistantPage() {
  const [mode, setMode] = useState<Mode>("free");
  const [lang, setLang] = useState("ur-PK");
  const [displayLang, setDisplayLang] = useState("ur-PK");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [recording, setRecording] = useState(false);
  const [partial, setPartial] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const [loadingVoice, setLoadingVoice] = useState(false);
  const [typed, setTyped] = useState("");
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const listenRef = useRef<ListenHandle | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(
    () => () => {
      recorderRef.current?.cancel();
      listenRef.current?.abort();
      audioRef.current?.pause();
      stopOnDeviceSpeech();
    },
    [],
  );

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy, partial]);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    stopOnDeviceSpeech();
    setSpeakingIndex(null);
  };

  /** Free mode speaks with the device voice; cloud mode uses the paid TTS route. */
  const speak = async (text: string, index: number) => {
    stopAudio();
    if (!text.trim()) return;
    if (mode === "free") {
      setSpeakingIndex(index);
      speakOnDevice(text, isRtl(text) ? displayLang : "en-US", () => setSpeakingIndex(null));
      return;
    }
    setLoadingVoice(true);
    try {
      const response = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) {
        const detail = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(detail.error ?? `Voice reply failed (${response.status})`);
      }
      const blob = await response.blob();
      const audio = new Audio(URL.createObjectURL(blob));
      audioRef.current = audio;
      audio.onended = () => setSpeakingIndex(null);
      audio.onerror = () => setSpeakingIndex(null);
      setSpeakingIndex(index);
      await audio.play();
    } catch (error) {
      setSpeakingIndex(null);
      toast.error(error instanceof Error ? error.message : "Could not play the voice reply");
    } finally {
      setLoadingVoice(false);
    }
  };

  /** Free path: answer locally from the built-in agronomy brain. */
  const answerFree = (question: string) => {
    stopAudio();
    const { answer } = answerOffline(question);
    let answerIndex = 0;
    setTurns((prev) => {
      const next = [
        ...prev,
        { role: "user" as const, content: question },
        { role: "assistant" as const, content: answer },
      ];
      answerIndex = next.length - 1;
      return next;
    });
    if (voiceOn) void speak(answer, answerIndex);
  };

  const send = async (payload: { audio?: Blob; text?: string }) => {
    setBusy(true);
    stopAudio();
    const history = turns.slice(-6);
    if (payload.text) setTurns((prev) => [...prev, { role: "user", content: payload.text as string }]);
    try {
      const form = new FormData();
      if (payload.audio) form.append("audio", payload.audio, "recording.wav");
      if (payload.text) form.append("text", payload.text);
      form.append("history", JSON.stringify(history));

      const response = await fetch("/api/voice", { method: "POST", body: form });
      const json = (await response.json()) as { transcript?: string; answer?: string; error?: string };
      if (!response.ok || json.error) throw new Error(json.error ?? `Request failed (${response.status})`);

      let answerIndex = 0;
      setTurns((prev) => {
        const next = [
          ...prev,
          ...(payload.text ? [] : [{ role: "user" as const, content: json.transcript ?? "" }]),
          { role: "assistant" as const, content: json.answer ?? "" },
        ];
        answerIndex = next.length - 1;
        return next;
      });
      if (voiceOn) void speak(json.answer ?? "", answerIndex);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const toggleRecording = async () => {
    if (mode === "free") {
      if (recording) {
        listenRef.current?.stop();
        listenRef.current = null;
        setRecording(false);
        return;
      }
      if (!speechRecognitionSupported()) {
        toast.error("This device cannot listen offline — please type your question.");
        return;
      }
      stopAudio();
      setPartial("");
      setRecording(true);
      listenRef.current = listenOnce(lang, {
        onPartial: setPartial,
        onResult: (text) => {
          setPartial("");
          answerFree(text);
        },
        onError: (message) => {
          setPartial("");
          setRecording(false);
          toast.error(message);
        },
        onEnd: () => {
          setRecording(false);
          listenRef.current = null;
        },
      });
      return;
    }

    if (recording) {
      const recorder = recorderRef.current;
      recorderRef.current = null;
      setRecording(false);
      if (!recorder) return;
      const blob = await recorder.stop();
      if (blob.size < 3000) {
        toast.error("That recording was too short — please try again.");
        return;
      }
      await send({ audio: blob });
      return;
    }
    try {
      stopAudio();
      recorderRef.current = await startRecording();
      setRecording(true);
    } catch {
      toast.error("Microphone access is needed to ask by voice.");
    }
  };

  const switchMode = (next: Mode) => {
    listenRef.current?.abort();
    listenRef.current = null;
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setRecording(false);
    setPartial("");
    stopAudio();
    setMode(next);
  };

  return (
    <DashboardShell
      title="Kisan Dost"
      description="مفت مشورہ • سنڌي • سرائيڪي • اردو • پنجابي • English"

      actions={
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle spoken replies"
          onClick={() => {
            setVoiceOn((on) => {
              if (on) stopAudio();
              return !on;
            });
          }}
        >
          {voiceOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
        </Button>
      }
    >
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <Card className="surface-card border-0">
          <CardContent className="space-y-3 p-4">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={mode === "free" ? "default" : "secondary"}
                className="gap-1.5"
                onClick={() => switchMode("free")}
              >
                <WifiOff className="size-3.5" /> Kisan Dost · free
              </Button>
              <Button
                size="sm"
                variant={mode === "cloud" ? "default" : "secondary"}
                className="gap-1.5"
                onClick={() => switchMode("cloud")}
              >
                <Sparkles className="size-3.5" /> Smarter (uses AI credits)
              </Button>
            </div>

            {mode === "free" && (
              <div className="flex flex-wrap gap-2">
                {LANGUAGES.map((item) => (
                  <Button
                    key={item.label}
                    size="sm"
                    variant={displayLang === DISPLAY_LANG_BY_LABEL[item.label] ? "secondary" : "ghost"}
                    className={cn("h-8 px-3 text-sm", displayLang === DISPLAY_LANG_BY_LABEL[item.label] && "ring-1 ring-primary")}
                    onClick={() => {
                      setLang(item.code);
                      setDisplayLang(DISPLAY_LANG_BY_LABEL[item.label] ?? item.code);
                    }}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            )}

            {mode === "cloud" && (
              <div className="flex flex-wrap gap-2">
                {["سنڌي", "سرائیکی", "اردو", "پنجابی", "English"].map((label) => (
                  <Badge key={label} variant="secondary">
                    {label}
                  </Badge>
                ))}
              </div>
            )}

            <p className="text-sm text-muted-foreground" dir="rtl">
              {mode === "free"
                ? "ڪسان دوست: بغير انٽرنيٽ ۽ بغير ڪريڊٽ مفت مشورو. مائيڪ تي ٽيپ ڪريو، فصل جو نالو ۽ مسئلو ٻڌايو."
                : "مائيڪ تي ٽيپ ڪريو، پنهنجي زبان ۾ سوال پڇو ۔ جواب ساڳي زبان ۾ ٻڌو ۽ پڙهو."}
            </p>

          </CardContent>
        </Card>

        <div ref={scrollRef} className="max-h-[52vh] space-y-3 overflow-y-auto pr-1">
          {turns.length === 0 && !busy && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Tap the microphone and ask about your crop, fertilizer, water or pests.
            </p>
          )}
          {turns.map((turn, index) => {
            const rtl = isRtl(turn.content);
            if (turn.role === "user") {
              return (
                <div
                  key={`${index}-user`}
                  dir={rtl ? "rtl" : "ltr"}
                  className={cn(
                    "ml-auto w-fit max-w-[88%] rounded-2xl bg-primary px-4 py-3 text-primary-foreground",
                    rtl ? "text-right text-[1.05rem] leading-9" : "text-[0.95rem] leading-7",
                  )}
                >
                  {turn.content}
                </div>
              );
            }
            const lines = formatAnswer(turn.content);
            const active = speakingIndex === index;
            return (
              <div key={`${index}-assistant`} className="max-w-[92%] space-y-2">
                <div
                  dir={rtl ? "rtl" : "ltr"}
                  className={cn(
                    "space-y-2 rounded-2xl bg-secondary px-4 py-3 text-secondary-foreground",
                    rtl ? "text-right text-[1.1rem] leading-[2.2rem] tracking-normal" : "text-[0.98rem] leading-7",
                  )}
                >
                  {lines.map((line, lineIndex) => (
                    <p key={lineIndex}>{line}</p>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1.5 px-2 text-xs text-muted-foreground"
                  onClick={() => (active ? stopAudio() : speak(turn.content, index))}
                  disabled={loadingVoice && !active}
                >
                  {loadingVoice && !active ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : active ? (
                    <Square className="size-3.5" />
                  ) : (
                    <Volume2 className="size-3.5" />
                  )}
                  {active ? "Stop" : "Listen"}
                </Button>
              </div>
            );
          })}
          {partial && (
            <div className="ml-auto w-fit max-w-[88%] rounded-2xl bg-primary/60 px-4 py-3 text-primary-foreground" dir="rtl">
              {partial}
            </div>
          )}
          {busy && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Listening and thinking…
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-3">
          <Button
            size="lg"
            onClick={toggleRecording}
            disabled={busy}
            className={cn("size-20 rounded-full", recording && "animate-pulse bg-destructive hover:bg-destructive")}
            aria-label={recording ? "Stop recording" : "Start recording"}
          >
            {recording ? <Square className="size-7" /> : <Mic className="size-8" />}
          </Button>
          <p className="text-xs text-muted-foreground">
            {recording ? "Listening… tap to stop" : mode === "free" ? "Tap to speak — free, no internet" : "Tap to speak"}
          </p>

          <form
            className="flex w-full gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const value = typed.trim();
              if (!value || busy) return;
              setTyped("");
              if (mode === "free") answerFree(value);
              else void send({ text: value });
            }}
          >
            <Input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="Or type your question…"
              disabled={busy}
            />
            <Button type="submit" size="icon" variant="secondary" disabled={busy || !typed.trim()} aria-label="Send">
              <Send className="size-4" />
            </Button>
          </form>
        </div>
      </div>
    </DashboardShell>
  );
}
