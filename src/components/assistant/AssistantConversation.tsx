import { Link, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Mic, Plus, Square, Volume2, VolumeX, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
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
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { getFieldIndexHistory } from "@/lib/agro.functions";
import {
  createAssistantConversation,
  saveAssistantConversationTurn,
  setAssistantConversationField,
} from "@/lib/assistant-conversations.functions";
import { startRecording, type VoiceRecorder } from "@/lib/audio-wav";
import { answerOffline } from "@/lib/offline-brain";
import { getFields } from "@/lib/farm.functions";
import {
  listenOnce,
  speakOnDevice,
  speechRecognitionSupported,
  stopOnDeviceSpeech,
  type ListenHandle,
} from "@/lib/speech-browser";
import { cn } from "@/lib/utils";

type SavedTurn = {
  id: string;
  role: "user" | "assistant";
  content: string;
  source: "ai" | "offline";
};
type ConversationData = {
  id: string;
  title: string;
  field_id: string | null;
  messages: Array<{ id: string; role: string; content: string; source: string }>;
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

function getMessageText(message: { parts: Array<{ type: string; text?: string }> }) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("");
}

export function AssistantConversation({ conversation }: { conversation: ConversationData }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [lang, setLang] = useState("ur-PK");
  const [displayLang, setDisplayLang] = useState("ur-PK");
  const [turns, setTurns] = useState<SavedTurn[]>(
    conversation.messages.flatMap((message) =>
      message.role === "user" || message.role === "assistant"
        ? [
            {
              id: message.id,
              role: message.role,
              content: message.content,
              source: message.source === "offline" ? "offline" : "ai",
            },
          ]
        : [],
    ),
  );
  const [recording, setRecording] = useState(false);
  const [partial, setPartial] = useState("");
  const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingVoice, setLoadingVoice] = useState(false);
  const [typed, setTyped] = useState("");
  const [selectedFieldId, setSelectedFieldId] = useState(conversation.field_id ?? "general");
  const [offlineNoticeShown, setOfflineNoticeShown] = useState(false);
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const listenRef = useRef<ListenHandle | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const transcriptRef = useRef<HTMLTextAreaElement>(null);

  const fetchFields = useServerFn(getFields);
  const fetchIndexHistory = useServerFn(getFieldIndexHistory);
  const saveOfflineTurn = useServerFn(saveAssistantConversationTurn);
  const updateConversationField = useServerFn(setAssistantConversationField);
  const createConversation = useServerFn(createAssistantConversation);
  const fieldsQuery = useQuery({ queryKey: ["fields"], queryFn: () => fetchFields() });
  const fields = fieldsQuery.data ?? [];
  const activeFieldId = selectedFieldId;
  const activeField = fields.find((field) => field.id === activeFieldId);
  const indexHistoryQuery = useQuery({
    queryKey: ["index-history", activeFieldId],
    queryFn: () => fetchIndexHistory({ data: { fieldId: activeFieldId, days: 120 } }),
    enabled: activeFieldId !== "general",
    staleTime: 10 * 60 * 1000,
  });

  useEffect(() => {
    transcriptRef.current?.focus();
  }, []);
  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
      listenRef.current?.abort();
      audioRef.current?.pause();
      stopOnDeviceSpeech();
    };
  }, []);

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

  const speak = async (text: string, id: string, source: SavedTurn["source"] = "ai") => {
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

  const saveOfflineExchange = async (turnId: string, question: string, answer: string) => {
    try {
      await saveOfflineTurn({
        data: { conversationId: conversation.id, turnId, question, answer, source: "offline" },
      });
      await queryClient.invalidateQueries({ queryKey: ["assistant-conversations"] });
    } catch {
      toast.error("This offline reply is shown here but could not be saved to your account yet.");
    }
  };

  const fallbackOffline = (question: string, turnId: string, showQuestion = false) => {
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
      toast.info(
        "Kisan Dost is answering from its built-in knowledge (no internet or AI credits right now).",
      );
    }
    const fullAnswer = `${answer}${fieldNote}`;
    setTurns((previous) => [
      ...previous,
      ...(showQuestion
        ? [
            {
              id: `${turnId}-user`,
              role: "user" as const,
              content: question,
              source: "offline" as const,
            },
          ]
        : []),
      { id: `${turnId}-assistant`, role: "assistant", content: fullAnswer, source: "offline" },
    ]);
    void saveOfflineExchange(turnId, question, fullAnswer);
    transcriptRef.current?.focus();
    if (voiceOn) void speak(fullAnswer, `${turnId}-assistant`, "offline");
  };

  const ask = async (payload: { audio?: Blob; text?: string }) => {
    if (busy) return;
    setBusy(true);
    stopAudio();
    const turnId = crypto.randomUUID();
    const question = payload.text?.trim() ?? "";
    if (question) {
      setTurns((previous) => [
        ...previous,
        { id: `${turnId}-user`, role: "user", content: question, source: "ai" },
      ]);
    }
    if (question && !navigator.onLine) {
      fallbackOffline(question, turnId);
      setBusy(false);
      return;
    }

    try {
      const form = new FormData();
      if (payload.audio) form.append("audio", payload.audio, "recording.wav");
      if (question) form.append("text", question);
      form.append("conversationId", conversation.id);
      form.append("turnId", turnId);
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
        if (question && !navigator.onLine) fallbackOffline(question, turnId);
        else toast.error(json.error ?? `Kisan Dost could not answer (${response.status}).`);
        return;
      }
      const heard = question || json.transcript || "";
      if (!question && heard) {
        setTurns((previous) => [
          ...previous,
          { id: `${turnId}-user`, role: "user", content: heard, source: "ai" },
        ]);
      }
      const assistantTurn = {
        id: `${turnId}-assistant`,
        role: "assistant" as const,
        content: json.answer,
        source: "ai" as const,
      };
      setTurns((previous) => [...previous, assistantTurn]);
      transcriptRef.current?.focus();
      if (voiceOn) void speak(assistantTurn.content, assistantTurn.id, assistantTurn.source);
      void queryClient.invalidateQueries({ queryKey: ["assistant-conversations"] });
      void router.invalidate();
    } catch (error) {
      if (question && !navigator.onLine) fallbackOffline(question, turnId);
      else
        toast.error(
          error instanceof Error ? error.message : "Could not reach Kisan Dost. Please try again.",
        );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (message: PromptInputMessage) => {
    const value = message.text.trim();
    if (!value || busy) return;
    setTyped("");
    void ask({ text: value });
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

  const changeField = async (fieldId: string) => {
    try {
      await updateConversationField({
        data: { conversationId: conversation.id, fieldId: fieldId === "general" ? null : fieldId },
      });
      setSelectedFieldId(fieldId);
      void queryClient.invalidateQueries({ queryKey: ["assistant-conversations"] });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not update this conversation's field.",
      );
    }
  };

  const startAnotherConversation = async () => {
    try {
      const next = await createConversation({ data: { fieldId: null } });
      await router.navigate({
        to: "/assistant/$conversationId",
        params: { conversationId: next.id },
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start a conversation.");
    }
  };

  return (
    <DashboardShell
      title="Kisan Dost"
      description={
        conversation.title === "New conversation" ? "New conversation" : conversation.title
      }
      actions={
        <>
          <Button asChild size="icon" variant="ghost" aria-label="Conversation history">
            <Link to="/assistant">
              <ArrowLeft className="size-4" />
            </Link>
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="New conversation"
            onClick={() => void startAnotherConversation()}
          >
            <Plus className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Toggle spoken replies"
            onClick={() =>
              setVoiceOn((on) => {
                if (on) stopAudio();
                return !on;
              })
            }
          >
            {voiceOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
          </Button>
        </>
      }
    >
      <div className="mx-auto flex h-[calc(100dvh-11rem)] max-w-3xl flex-col gap-3">
        <Card className="surface-card border-0">
          <CardContent className="space-y-3 p-4">
            <Select value={activeFieldId} onValueChange={(value) => void changeField(value)}>
              <SelectTrigger aria-label="Field context" className="w-full sm:max-w-md">
                <SelectValue placeholder="Choose a field" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="general">General question</SelectItem>
                {fields.map((field) => (
                  <SelectItem key={field.id} value={field.id}>
                    {field.name}
                    {field.crop_type ? ` · ${field.crop_type}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span>سنڌي</span>
              <span>سرائیکی</span>
              <span>اردو</span>
              <span>پنجابی</span>
              <span>English</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map((item) => (
                <Button
                  key={item.label}
                  size="sm"
                  variant={
                    displayLang === DISPLAY_LANG_BY_LABEL[item.label] ? "secondary" : "ghost"
                  }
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
              ڪسان دوست: مائيڪ تي ٽيپ ڪريو، پنهنجي زبان ۾ فصل ۽ مسئلو ٻڌايو. جواب ساڳي زبان ۾ ٻڌو ۽
              پڙهو.
            </p>
          </CardContent>
        </Card>

        <Conversation className="min-h-0 flex-1 rounded-md border border-border bg-background">
          <ConversationContent className="gap-4 p-4">
            {turns.length === 0 ? (
              <ConversationEmptyState
                title="Start a conversation"
                description="Ask Kisan Dost about your crop, field, water or pests."
              />
            ) : (
              turns.map((turn) => {
                const rtl = isRtl(turn.content);
                const parts = [{ type: "text" as const, text: turn.content }];
                const active = speakingId === turn.id;
                return (
                  <div key={turn.id} className="space-y-1">
                    <Message from={turn.role} dir={rtl ? "rtl" : "ltr"}>
                      <MessageContent
                        className={cn(
                          turn.role === "user" &&
                            "group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground",
                          rtl && "text-right text-[1.05rem] leading-9",
                        )}
                      >
                        {parts.map((part, index) =>
                          part.type === "text" ? (
                            <MessageResponse
                              key={`${turn.id}-${index}`}
                              className={rtl ? "leading-9" : "leading-7"}
                            >
                              {getMessageText({ parts })}
                            </MessageResponse>
                          ) : null,
                        )}
                      </MessageContent>
                    </Message>
                    {turn.role === "assistant" && (
                      <div className="flex items-center gap-2 pl-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 gap-1.5 px-2 text-xs text-muted-foreground"
                          onClick={() =>
                            active ? stopAudio() : void speak(turn.content, turn.id, turn.source)
                          }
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
                            "Kisan Dost AI"
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            {partial && (
              <Message from="user" dir="rtl">
                <MessageContent className="group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground">
                  {partial}
                </MessageContent>
              </Message>
            )}
            {busy && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Kisan Dost is thinking…
              </div>
            )}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        <div className="flex items-center gap-3">
          <Button
            size="lg"
            onClick={() => void toggleRecording()}
            disabled={busy}
            className={cn(
              "size-12 shrink-0 rounded-full",
              recording && "animate-pulse bg-destructive hover:bg-destructive",
            )}
            aria-label={recording ? "Stop recording" : "Start recording"}
          >
            {recording ? <Square className="size-5" /> : <Mic className="size-5" />}
          </Button>
          <PromptInput onSubmit={handleSubmit} className="min-w-0 flex-1" data-chat-composer>
            <PromptInputTextarea
              ref={transcriptRef}
              value={typed}
              placeholder="Ask Kisan Dost…"
              onChange={(event) => setTyped(event.currentTarget.value)}
              disabled={busy}
              className="min-h-12"
            />
            <PromptInputFooter className="justify-end px-2 pb-2">
              <PromptInputSubmit
                status={busy ? "submitted" : "ready"}
                disabled={busy || !typed.trim()}
              >
                <span className="sr-only">Send</span>
              </PromptInputSubmit>
            </PromptInputFooter>
          </PromptInput>
        </div>
      </div>
    </DashboardShell>
  );
}
