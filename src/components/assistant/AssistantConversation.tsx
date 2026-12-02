import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Leaf, Loader2, Mic, Square, Volume2, VolumeX, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  type PromptInputMessage,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { startRecording, type VoiceRecorder } from "@/lib/audio-wav";
import { answerOffline } from "@/lib/offline-brain";
import { getFieldIndexHistory } from "@/lib/agro.functions";
import { getFields } from "@/lib/farm.functions";
import {
  getAssistantConversation,
  saveAssistantConversationMessage,
  setAssistantConversationField,
} from "@/lib/assistant-conversations.functions";
import { supabase } from "@/integrations/supabase/client";
import {
  listenOnce,
  speakOnDevice,
  speechRecognitionSupported,
  stopOnDeviceSpeech,
  type ListenHandle,
} from "@/lib/speech-browser";
import { cn } from "@/lib/utils";

type Turn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  source: "ai" | "offline";
};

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

export function AssistantConversation({ conversationId }: { conversationId: string }) {
  const [lang, setLang] = useState("ur-PK");
  const [displayLang, setDisplayLang] = useState("ur-PK");
  const [pendingTurns, setPendingTurns] = useState<Turn[]>([]);
  const [recording, setRecording] = useState(false);
  const [partial, setPartial] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingVoice, setLoadingVoice] = useState(false);
  const [typed, setTyped] = useState("");
  const [offlineNoticeShown, setOfflineNoticeShown] = useState(false);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const listenRef = useRef<ListenHandle | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const queryClient = useQueryClient();

  const fetchConversation = useServerFn(getAssistantConversation);
  const saveMessage = useServerFn(saveAssistantConversationMessage);
  const updateConversationField = useServerFn(setAssistantConversationField);
  const fetchFields = useServerFn(getFields);
  const fetchIndexHistory = useServerFn(getFieldIndexHistory);
  const conversationQuery = useQuery({
    queryKey: ["assistant-conversation", conversationId],
    queryFn: () => fetchConversation({ data: { conversationId } }),
  });
  const fieldsQuery = useQuery({ queryKey: ["fields"], queryFn: () => fetchFields() });
  const fields = fieldsQuery.data ?? [];
  const activeFieldId = conversationQuery.data?.field_id ?? "general";
  const activeField = fields.find((field) => field.id === activeFieldId);
  const indexHistoryQuery = useQuery({
    queryKey: ["index-history", activeFieldId],
    queryFn: () => fetchIndexHistory({ data: { fieldId: activeFieldId, days: 120 } }),
    enabled: activeFieldId !== "general",
    staleTime: 10 * 60 * 1000,
  });
  const turns: Turn[] = [
    ...(conversationQuery.data?.messages ?? []).map((message) => ({
      id: message.id,
      role: message.role as Turn["role"],
      content: message.content,
      source: message.source as Turn["source"],
    })),
    ...pendingTurns,
  ];

  useEffect(() => {
    setPendingTurns([]);
    textareaRef.current?.focus();
  }, [conversationId]);

  useEffect(
    () => () => {
      recorderRef.current?.cancel();
      listenRef.current?.abort();
      audioRef.current?.pause();
      stopOnDeviceSpeech();
    },
    [],
  );

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    stopOnDeviceSpeech();
    setSpeakingId(null);
  };

  const speakWithDevice = (text: string, id: string) => {
    setSpeakingId(id);
    speakOnDevice(text, isRtl(text) ? displayLang : "en-US", () => setSpeakingId(null));
  };

  const speak = async (text: string, id: string, source: Turn["source"] = "ai") => {
    stopAudio();
    if (!text.trim()) return;
    if (source === "offline" || !navigator.onLine) {
      speakWithDevice(text, id);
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
      audio.onended = () => setSpeakingId(null);
      audio.onerror = () => setSpeakingId(null);
      setSpeakingId(id);
      await audio.play();
    } catch {
      speakWithDevice(text, id);
    } finally {
      setLoadingVoice(false);
    }
  };

  const appendTurn = (role: Turn["role"], content: string, source: Turn["source"] = "ai") => {
    const turn = { id: crypto.randomUUID(), role, content, source };
    setPendingTurns((previous) => [...previous, turn]);
    return turn;
  };

  const persistOfflineExchange = async (question: string, answer: string) => {
    try {
      await saveMessage({ data: { conversationId, role: "user", content: question, source: "offline" } });
      await saveMessage({ data: { conversationId, role: "assistant", content: answer, source: "offline" } });
    } catch {
      toast.error("This offline reply is visible now, but couldn’t be saved to your account. Reconnect and ask again to save it.");
    }
  };

  const fallbackOffline = async (question: string) => {
    const { answer } = answerOffline(question);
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
    const fieldNote = activeField
      ? isRtl(question)
        ? `\n\nمنتخب کھیت ${activeField.name} ہے${activeField.crop_type ? `، فصل ${activeField.crop_type}` : ""}۔ ${readingLabels.length ? `محفوظ پرانی ریڈنگ: ${readingLabels.join("، ")}، تاریخ ${readingDate ?? "نامعلوم"}۔` : "اس کھیت کی محفوظ سیٹلائٹ ریڈنگ موجود نہیں۔"} یہ تازہ لائیو پیمائش نہیں؛ تازہ سیٹلائٹ اور موسم کی جانچ کے لیے انٹرنیٹ درکار ہے۔`
        : `\n\nSelected field: ${activeField.name}${activeField.crop_type ? ` (${activeField.crop_type})` : ""}. ${readingLabels.length ? `Cached readings: ${readingLabels.join(", ")} from ${readingDate ?? "an unknown date"}.` : "No saved satellite readings are available."} These are not live readings; a fresh satellite and weather check needs internet.`
      : "";
    if (!offlineNoticeShown) {
      setOfflineNoticeShown(true);
      toast.info("Kisan Dost is answering from its built-in knowledge (no internet or AI credits right now). The reply will be saved when your connection is available.");
    }
    const fullAnswer = `${answer}${fieldNote}`;
    const assistantTurn = appendTurn("assistant", fullAnswer, "offline");
    await persistOfflineExchange(question, fullAnswer);
    if (voiceOn) void speak(fullAnswer, assistantTurn.id, "offline");
  };

  const ask = async (payload: { audio?: Blob; text?: string }) => {
    const question = payload.text?.trim() ?? "";
    const optimisticUser = question ? appendTurn("user", question) : null;
    setBusy(true);
    stopAudio();

    if (question && !navigator.onLine) {
      await fallbackOffline(question);
      setBusy(false);
      textareaRef.current?.focus();
      return;
    }

    try {
      const form = new FormData();
      form.append("conversationId", conversationId);
      if (payload.audio) form.append("audio", payload.audio, "recording.wav");
      if (question) form.append("text", question);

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
        if (!question && json.transcript) appendTurn("user", json.transcript);
        toast.error(json.error ?? `Kisan Dost could not answer (${response.status}).`);
        return;
      }

      if (!question && json.transcript) appendTurn("user", json.transcript);
      const assistantTurn = appendTurn("assistant", json.answer);
      void queryClient.invalidateQueries({ queryKey: ["assistant-conversations"] });
      if (voiceOn) void speak(json.answer, assistantTurn.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not reach Kisan Dost. Please try again.");
    } finally {
      setBusy(false);
      textareaRef.current?.focus();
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

  const handleSubmit = (message: PromptInputMessage) => {
    const value = message.text.trim();
    if (!value || busy) return;
    setTyped("");
    void ask({ text: value });
  };

  const changeField = async (fieldId: string) => {
    try {
      const nextId = fieldId === "general" ? null : fieldId;
      await updateConversationField({ data: { conversationId, fieldId: nextId } });
      queryClient.setQueryData(["assistant-conversation", conversationId], (current: typeof conversationQuery.data) =>
        current ? { ...current, field_id: nextId } : current,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update this conversation’s field.");
    }
  };

  if (conversationQuery.isLoading) {
    return <DashboardShell title="Kisan Dost"><div className="mx-auto grid min-h-72 max-w-2xl place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div></DashboardShell>;
  }
  if (conversationQuery.isError || !conversationQuery.data) {
    return <DashboardShell title="Kisan Dost"><div className="mx-auto max-w-2xl py-10 text-center text-muted-foreground">This conversation could not be opened.</div></DashboardShell>;
  }

  const savedTurns = conversationQuery.data.messages.map((message) => ({
    id: message.id,
    role: message.role as Turn["role"],
    content: message.content,
    source: message.source as Turn["source"],
  }));
  const visibleTurns = [...savedTurns, ...pendingTurns];

  return (
    <DashboardShell
      title={conversationQuery.data.title}
      description="مشورو • سنڌي • سرائيڪي • اردو • پنجابي • English"
      actions={
        <>
          <Link to="/assistant" aria-label="Conversation history" title="Conversation history" className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"><ArrowLeft className="size-5" /></Link>
          <Button variant="ghost" size="icon" aria-label="Toggle spoken replies" onClick={() => setVoiceOn((on) => { if (on) stopAudio(); return !on; })}>
            {voiceOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
          </Button>
        </>
      }
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <Card className="surface-card border-0">
          <CardContent className="space-y-3 p-4">
            <Select value={activeFieldId} onValueChange={(value) => void changeField(value)}>
              <SelectTrigger aria-label="Field context" className="w-full sm:max-w-md"><SelectValue placeholder="Choose a field" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="general">General question</SelectItem>
                {fields.map((field) => <SelectItem key={field.id} value={field.id}>{field.name}{field.crop_type ? ` · ${field.crop_type}` : ""}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="flex flex-wrap gap-2">{["سنڌي", "سرائیکی", "اردو", "پنجابی", "English"].map((label) => <Badge key={label} variant="secondary">{label}</Badge>)}</div>
            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map((item) => (
                <Button key={item.label} size="sm" variant={displayLang === DISPLAY_LANG_BY_LABEL[item.label] ? "secondary" : "ghost"} className={cn("h-8 px-3 text-sm", displayLang === DISPLAY_LANG_BY_LABEL[item.label] && "ring-1 ring-primary")} onClick={() => { setLang(item.code); setDisplayLang(DISPLAY_LANG_BY_LABEL[item.label] ?? item.code); }}>{item.label}</Button>
              ))}
            </div>
            <p className="text-sm text-muted-foreground" dir="rtl">ڪسان دوست: مائيڪ تي ٽيپ ڪريو، پنهنجي زبان ۾ فصل ۽ مسئلو ٻڌايو. جواب ساڳي زبان ۾ ٻڌو ۽ پڙهو.</p>
          </CardContent>
        </Card>

        <Conversation className="h-[46vh] min-h-64 max-h-[52vh] rounded-md border border-border bg-background">
          <ConversationContent className="gap-4 p-4">
            {visibleTurns.length === 0 ? (
              <ConversationEmptyState icon={<Leaf className="size-10" />} title="Start a conversation" description="Ask Kisan Dost about your crop, water, soil, or pests." />
            ) : visibleTurns.map((turn) => {
              const rtl = isRtl(turn.content);
              const active = speakingId === turn.id;
              return (
                <Message from={turn.role} key={turn.id} dir={rtl ? "rtl" : "ltr"} className={cn(rtl && "text-right")}>
                  <MessageContent className={cn(turn.role === "user" && "!bg-primary !text-primary-foreground", rtl && "text-[1.05rem] leading-9")}>
                    {turn.role === "assistant" ? <MessageResponse>{turn.content}</MessageResponse> : turn.content}
                  </MessageContent>
                  {turn.role === "assistant" && (
                    <div className="flex items-center gap-2">
                      <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-xs text-muted-foreground" onClick={() => (active ? stopAudio() : void speak(turn.content, turn.id, turn.source))} disabled={loadingVoice && !active}>
                        {loadingVoice && !active ? <Loader2 className="size-3.5 animate-spin" /> : active ? <Square className="size-3.5" /> : <Volume2 className="size-3.5" />}{active ? "Stop" : "Listen"}
                      </Button>
                      <span className="flex items-center gap-1 text-[0.7rem] text-muted-foreground">{turn.source === "offline" ? <><WifiOff className="size-3" /> built-in</> : <><Leaf className="size-3" /> Kisan Dost</>}</span>
                    </div>
                  )}
                </Message>
              );
            })}
            {partial && <div className="ml-auto w-fit max-w-[88%] rounded-lg bg-primary/80 px-4 py-3 text-primary-foreground" dir="rtl">{partial}</div>}
            {busy && <Shimmer className="px-2 text-sm">Kisan Dost is thinking…</Shimmer>}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-3">
          <Button size="lg" onClick={() => void toggleRecording()} disabled={busy} className={cn("size-16 rounded-full", recording && "animate-pulse bg-destructive hover:bg-destructive")} aria-label={recording ? "Stop recording" : "Start recording"}>
            {recording ? <Square className="size-6" /> : <Mic className="size-7" />}
          </Button>
          <p className="text-xs text-muted-foreground">{recording ? "Listening… tap to stop" : "Tap to speak in your own language"}</p>
          <PromptInput className="w-full" onSubmit={handleSubmit}>
            <PromptInputTextarea ref={textareaRef} value={typed} onChange={(event) => setTyped(event.currentTarget.value)} placeholder="Or type your question…" disabled={busy} aria-label="Your question" />
            <PromptInputFooter className="justify-end">
              <PromptInputSubmit status={busy ? "submitted" : "ready"} disabled={busy || !typed.trim()} aria-label="Send question" />
            </PromptInputFooter>
          </PromptInput>
        </div>
      </div>
    </DashboardShell>
  );
}