import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Send, Square, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { startRecording, type VoiceRecorder } from "@/lib/audio-wav";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/assistant")({
  head: () => ({
    meta: [
      { title: "Voice assistant — TerraSense" },
      {
        name: "description",
        content:
          "Ask farming questions by voice in Sindhi, Saraiki, Urdu, Punjabi or English and hear the answer in the same language.",
      },
      { property: "og:title", content: "Voice assistant — TerraSense" },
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

type Turn = { role: "user" | "assistant"; content: string };

const SPEECH_LANGS = [
  { test: /[ھڻڊٺڏڄݪ]/, lang: "sd-IN" },
  { test: /[ٻڳݙ]/, lang: "ur-PK" },
  { test: /[\u0600-\u06FF]/, lang: "ur-PK" },
];

function speechLangFor(text: string) {
  for (const entry of SPEECH_LANGS) if (entry.test.test(text)) return entry.lang;
  return "en-US";
}

function speak(text: string, enabled: boolean) {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const wanted = speechLangFor(text);
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = wanted;
  utterance.rate = 0.95;
  const voices = window.speechSynthesis.getVoices();
  const match =
    voices.find((voice) => voice.lang.replace("_", "-") === wanted) ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith(wanted.slice(0, 2)));
  if (match) utterance.voice = match;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function AssistantPage() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [typed, setTyped] = useState("");
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
    return () => {
      recorderRef.current?.cancel();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  const send = async (payload: { audio?: Blob; text?: string }) => {
    setBusy(true);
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

      setTurns((prev) => [
        ...prev,
        ...(payload.text ? [] : [{ role: "user" as const, content: json.transcript ?? "" }]),
        { role: "assistant" as const, content: json.answer ?? "" },
      ]);
      speak(json.answer ?? "", voiceOn);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const toggleRecording = async () => {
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
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      recorderRef.current = await startRecording();
      setRecording(true);
    } catch {
      toast.error("Microphone access is needed to ask by voice.");
    }
  };

  return (
    <DashboardShell
      title="Voice assistant"
      description="سنڌي • سرائيڪي • اردو • پنجابي • English"
      actions={
        <Button variant="ghost" size="icon" aria-label="Toggle spoken replies" onClick={() => setVoiceOn((on) => !on)}>
          {voiceOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
        </Button>
      }
    >
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <Card className="surface-card border-0">
          <CardContent className="p-4">
            <div className="flex flex-wrap gap-2">
              {["سنڌي", "سرائیکی", "اردو", "پنجابی", "English"].map((label) => (
                <Badge key={label} variant="secondary">
                  {label}
                </Badge>
              ))}
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              مائيڪ تي ٽيپ ڪريو، پنهنجي زبان ۾ سوال پڇو ۔ جواب ساڳي زبان ۾ ملندو.
            </p>
          </CardContent>
        </Card>

        <div ref={scrollRef} className="max-h-[52vh] space-y-3 overflow-y-auto pr-1">
          {turns.length === 0 && !busy && (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Tap the microphone and ask about your crop, fertilizer, water or pests.
            </p>
          )}
          {turns.map((turn, index) => (
            <div
              key={`${index}-${turn.role}`}
              className={cn(
                "w-fit max-w-[88%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-relaxed",
                turn.role === "user"
                  ? "ml-auto bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground",
              )}
            >
              {turn.content}
            </div>
          ))}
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
            {recording ? "Recording… tap to send" : "Tap to speak"}
          </p>

          <form
            className="flex w-full gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const value = typed.trim();
              if (!value || busy) return;
              setTyped("");
              void send({ text: value });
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
