import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mic, Send, Square, Volume2, VolumeX, WifiOff, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { startRecording, type VoiceRecorder } from "@/lib/audio-wav";
import { answerOffline } from "@/lib/offline-brain";
import { getFields } from "@/lib/farm.functions";
import { getFieldIndexHistory } from "@/lib/agro.functions";
import { supabase } from "@/integrations/supabase/client";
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
      { title: "Kisan Dost — voice farm adviser" },
      {
        name: "description",
        content:
          "Kisan Dost answers farming questions by voice in Sindhi, Saraiki, Urdu, Punjabi or English and speaks the reply back — smart online, and still helpful offline in the field.",
      },
      { property: "og:title", content: "Kisan Dost — voice farm adviser" },
      {
        property: "og:description",
        content: "Voice agronomy advice for Pakistani farmers in Sindhi, Saraiki, Urdu and Punjabi.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),

  component: AssistantPage,
});

type Turn = { role: "user" | "assistant"; content: string; source?: "ai" | "offline" };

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
  const [selectedFieldId, setSelectedFieldId] = useState("");
  const [offlineNoticeShown, setOfflineNoticeShown] = useState(false);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const listenRef = useRef<ListenHandle | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const fetchFields = useServerFn(getFields);
  const fetchIndexHistory = useServerFn(getFieldIndexHistory);
  const fieldsQuery = useQuery({ queryKey: ["fields"], queryFn: () => fetchFields() });
  const fields = fieldsQuery.data ?? [];
  const activeFieldId = selectedFieldId || fields[0]?.id || "general";
  const activeField = fields.find((field) => field.id === activeFieldId);
  const indexHistoryQuery = useQuery({
    queryKey: ["index-history", activeFieldId],
    queryFn: () => fetchIndexHistory({ data: { fieldId: activeFieldId, days: 120 } }),
    enabled: activeFieldId !== "general",
    staleTime: 10 * 60 * 1000,
  });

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

  const speakWithDevice = (text: string, index: number) => {
    setSpeakingIndex(index);
    speakOnDevice(text, isRtl(text) ? displayLang : "en-US", () => setSpeakingIndex(null));
  };

  /** Natural cloud voice when online; device voice as an automatic fallback. */
  const speak = async (text: string, index: number, source: Turn["source"] = "ai") => {
    stopAudio();
    if (!text.trim()) return;
    if (source === "offline" || !navigator.onLine) {
      speakWithDevice(text, index);
      return;
    }
    setLoadingVoice(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error("Please sign in again to play spoken replies.");
      const response = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) throw new Error("cloud voice unavailable");
      const blob = await response.blob();
      const audio = new Audio(URL.createObjectURL(blob));
      audioRef.current = audio;
      audio.onended = () => setSpeakingIndex(null);
      audio.onerror = () => setSpeakingIndex(null);
      setSpeakingIndex(index);
      await audio.play();
    } catch {
      speakWithDevice(text, index);
    } finally {
      setLoadingVoice(false);
    }
  };

  const pushTurns = (question: string | null, answer: string, source: Turn["source"]) => {
    let answerIndex = 0;
    setTurns((prev) => {
      const next = [
        ...prev,
        ...(question ? [{ role: "user" as const, content: question }] : []),
        { role: "assistant" as const, content: answer, source },
      ];
      answerIndex = next.length - 1;
      return next;
    });
    if (voiceOn) void speak(answer, answerIndex, source);
  };

  const fallbackOffline = (question: string) => {
    const { answer } = answerOffline(question);
    const field = activeField;
    const cachedRows = indexHistoryQuery.data ?? [];
    const latestByType = new Map<string, (typeof cachedRows)[number]>();
    for (const row of cachedRows) latestByType.set(row.index_type, row);
    const readingLabels = ["NDVI", "NDRE", "GNDVI"]
      .map((type) => {
        const row = latestByType.get(type);
        return row ? `${type} ${Number(row.value).toFixed(2)}` : null;
      })
      .filter((value): value is string => value !== null);
    const readingDate = cachedRows.at(-1)?.captured_on;
    const fieldNote = field
      ? isRtl(question)
        ? `\n\nمنتخب کھیت ${field.name} ہے${field.crop_type ? `، فصل ${field.crop_type}` : ""}۔ ${readingLabels.length ? `محفوظ پرانی ریڈنگ: ${readingLabels.join("، ")}، تاریخ ${readingDate ?? "نامعلوم"}۔` : "اس کھیت کی محفوظ سیٹلائٹ ریڈنگ موجود نہیں۔"} یہ تازہ لائیو پیمائش نہیں؛ تازہ سیٹلائٹ اور موسم کی جانچ کے لیے انٹرنیٹ درکار ہے۔`
        : `\n\nSelected field: ${field.name}${field.crop_type ? ` (${field.crop_type})` : ""}. ${readingLabels.length ? `Cached readings: ${readingLabels.join(", ")} from ${readingDate ?? "an unknown date"}.` : "No saved satellite readings are available."} These are not live readings; a fresh satellite and weather check needs internet.`
      : "";
    if (!offlineNoticeShown) {
      setOfflineNoticeShown(true);
      toast.info("Kisan Dost is answering from its built-in knowledge (no internet or AI credits right now).");
    }
    pushTurns(null, `${answer}${fieldNote}`, "offline");
  };

  /** Ask the real Kisan Dost AI; fall back to the built-in adviser if it cannot be reached. */
  const ask = async (payload: { audio?: Blob; text?: string }) => {
    setBusy(true);
    stopAudio();
    const history = turns.slice(-6).map(({ role, content }) => ({ role, content }));
    if (payload.text) setTurns((prev) => [...prev, { role: "user", content: payload.text as string }]);

    if (payload.text && !navigator.onLine) {
      fallbackOffline(payload.text);
      setBusy(false);
      return;
    }

    try {
      const form = new FormData();
      if (payload.audio) form.append("audio", payload.audio, "recording.wav");
      if (payload.text) form.append("text", payload.text);
      if (activeFieldId !== "general") form.append("fieldId", activeFieldId);
      form.append("history", JSON.stringify(history));

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        toast.error("Please sign in again to use Kisan Dost.");
        return;
      }
      const response = await fetch("/api/voice", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: form,
      });
      const json = (await response.json().catch(() => ({}))) as {
        transcript?: string;
        answer?: string;
        error?: string;
      };
      if (!response.ok || json.error || !json.answer) {
        toast.error(json.error ?? `Kisan Dost could not answer (${response.status}).`);
        return;
      }

      pushTurns(payload.text ? null : (json.transcript ?? ""), json.answer, "ai");
    } catch (error) {
      const question = payload.text ?? "";
      if (question && !navigator.onLine) fallbackOffline(question);
      else toast.error(error instanceof Error ? error.message : "Could not reach Kisan Dost. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const toggleRecording = async () => {
    if (recording) {
      if (listenRef.current) {
        listenRef.current.stop();
        listenRef.current = null;
        setRecording(false);
        return;
      }
      const recorder = recorderRef.current;
      recorderRef.current = null;
      setRecording(false);
      if (!recorder) return;
      const blob = await recorder.stop();
      if (blob.size < 3000) {
        toast.error("That recording was too short — please try again.");
        return;
      }
      await ask({ audio: blob });
      return;
    }

    stopAudio();

    // Device speech recognition first: it is free, fast, and works with weak signal.
    if (speechRecognitionSupported()) {
      setPartial("");
      setRecording(true);
      listenRef.current = listenOnce(lang, {
        onPartial: setPartial,
        onResult: (text) => {
          setPartial("");
          void ask({ text });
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

    try {
      recorderRef.current = await startRecording();
      setRecording(true);
    } catch {
      toast.error("Microphone access is needed to ask by voice.");
    }
  };

  return (
    <DashboardShell
      title="Kisan Dost"
      description="مشورو • سنڌي • سرائيڪي • اردو • پنجابي • English"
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
            <Select value={activeFieldId} onValueChange={setSelectedFieldId}>
              <SelectTrigger aria-label="Field context" className="w-full sm:max-w-md">
                <SelectValue placeholder="Choose a field" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="general">General question</SelectItem>
                {fields.map((field) => (
                  <SelectItem key={field.id} value={field.id}>
                    {field.name}{field.crop_type ? ` · ${field.crop_type}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex flex-wrap gap-2">
              {["سنڌي", "سرائیکی", "اردو", "پنجابی", "English"].map((label) => (
                <Badge key={label} variant="secondary">
                  {label}
                </Badge>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map((item) => (
                <Button
                  key={item.label}
                  size="sm"
                  variant={displayLang === DISPLAY_LANG_BY_LABEL[item.label] ? "secondary" : "ghost"}
                  className={cn(
                    "h-8 px-3 text-sm",
                    displayLang === DISPLAY_LANG_BY_LABEL[item.label] && "ring-1 ring-primary",
                  )}
                  onClick={() => {
                    setLang(item.code);
                    setDisplayLang(DISPLAY_LANG_BY_LABEL[item.label] ?? item.code);
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </div>

            <p className="text-sm text-muted-foreground" dir="rtl">
              ڪسان دوست: مائيڪ تي ٽيپ ڪريو، پنهنجي زبان ۾ فصل ۽ مسئلو ٻڌايو. جواب ساڳي زبان ۾ ٻڌو ۽ پڙهو.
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
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1.5 px-2 text-xs text-muted-foreground"
                    onClick={() => (active ? stopAudio() : speak(turn.content, index, turn.source))}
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
                  <span className="flex items-center gap-1 text-[0.7rem] text-muted-foreground">
                    {turn.source === "offline" ? (
                      <>
                        <WifiOff className="size-3" /> built-in
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-3" /> Kisan Dost AI
                      </>
                    )}
                  </span>
                </div>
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
              <Loader2 className="size-4 animate-spin" /> Kisan Dost is thinking…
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
            {recording ? "Listening… tap to stop" : "Tap to speak in your own language"}
          </p>

          <form
            className="flex w-full gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const value = typed.trim();
              if (!value || busy) return;
              setTyped("");
              void ask({ text: value });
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
