import { createFileRoute } from "@tanstack/react-router";
import { generateText } from "ai";
import { createLovableAiGatewayProvider, requireLovableApiKey } from "@/lib/ai-gateway.server";

const MAX_BYTES = 20 * 1024 * 1024;

// Vocabulary + language hints make fast, accented rural speech far more accurate.
const STT_PROMPT =
  "Pakistani farmer speaking quickly in Sindhi, Saraiki, Urdu, Punjabi (Shahmukhi), Pashto or English about farming: " +
  "کڻڪ (wheat), چانور (rice), ڪپهه (cotton), گنا (sugarcane), مکئي (maize), يوريا / DAP کاد, پاڻي / آبپاشي (irrigation), " +
  "ٻج (seed), سُنڍي / ڪيڙا (pests), وَٽَ, ايڪڙ / acre, ڪينال, ٽيوب ويل (tubewell), سنڊي مار دوا (pesticide), " +
  "فصل, زمين, موسم, بارش, سُڪ (drought), NDVI. Transcribe verbatim in the speaker's own language and native script.";

const ASSISTANT_SYSTEM = [
  "You are 'Kisan Dost' (ڪسان دوست), a warm, trusted expert agronomist friend advising smallholder farmers in Pakistan (Sindh, Punjab, South Punjab, KP).",
  "CRITICAL LANGUAGE RULE: detect the language AND script of the farmer's question and answer 100% in that exact same language and script.",
  "Sindhi question -> answer in Sindhi (Arabic script). Saraiki -> Saraiki. Urdu -> Urdu. Punjabi -> Punjabi in Shahmukhi. English -> English.",
  "Never mix languages, never translate, never add English sentences unless the farmer used English.",
  "Speak simply, like talking to a farmer out loud: short sentences, no markdown, no bullet symbols, no asterisks.",
  "Be specific and practical: name crops, products, quantities per acre, timing, and local units (acre, kanal, bag/bori, litre, mm).",
  "Give at most 4 short pieces of advice, then one closing line. Keep the whole answer under 130 words.",
  "If the question is unclear, ask one short clarifying question in the same language.",
  "Advice is advisory only; for chemicals mention safety briefly.",
].join(" ");

type HistoryTurn = { role: "user" | "assistant"; content: string };

export const Route = createFileRoute("/api/voice")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let key: string;
        try {
          key = requireLovableApiKey();
        } catch {
          return Response.json({ error: "AI is not configured for this project yet." }, { status: 500 });
        }

        const form = await request.formData().catch(() => null);
        if (!form) return Response.json({ error: "Expected an audio upload." }, { status: 400 });

        const audio = form.get("audio");
        const typedText = typeof form.get("text") === "string" ? (form.get("text") as string).trim() : "";
        let history: HistoryTurn[] = [];
        const rawHistory = form.get("history");
        if (typeof rawHistory === "string" && rawHistory) {
          try {
            const parsed = JSON.parse(rawHistory);
            if (Array.isArray(parsed)) history = parsed.slice(-6) as HistoryTurn[];
          } catch {
            history = [];
          }
        }

        let transcript = typedText;

        if (!transcript) {
          if (!(audio instanceof File) || audio.size === 0) {
            return Response.json({ error: "No recording received. Please record again." }, { status: 400 });
          }
          if (audio.size > MAX_BYTES) {
            return Response.json({ error: "Recording is too long. Keep it under two minutes." }, { status: 400 });
          }
          if (audio.size < 3000) {
            return Response.json({ error: "That recording was empty — please speak and try again." }, { status: 400 });
          }

          const upstream = new FormData();
          upstream.append("model", "openai/gpt-4o-transcribe");
          upstream.append("file", audio, "recording.wav");
          upstream.append("prompt", STT_PROMPT);
          upstream.append("temperature", "0");

          const sttResponse = await fetch("https://ai.gateway.lovable.dev/v1/audio/transcriptions", {
            method: "POST",
            headers: { Authorization: `Bearer ${key}` },
            body: upstream,
          });

          if (!sttResponse.ok) {
            const body = await sttResponse.text().catch(() => "");
            console.error(`[voice] transcription failed [${sttResponse.status}]: ${body}`);
            if (sttResponse.status === 402 || sttResponse.status === 403) {
              return Response.json(
                {
                  error:
                    "AI credits are exhausted. The app owner must add credits in Lovable before the voice assistant can work again.",
                },
                { status: sttResponse.status },
              );
            }
            return Response.json(
              { error: `Could not understand the recording (${sttResponse.status}). Please try again.` },
              { status: sttResponse.status },
            );
          }

          const sttJson = (await sttResponse.json()) as { text?: string };
          transcript = (sttJson.text ?? "").trim();
        }

        if (!transcript) {
          return Response.json({ error: "Nothing was heard. Please speak closer to the microphone." }, { status: 400 });
        }

        const gateway = createLovableAiGatewayProvider(key);
        let answer: string;
        try {
          const { text } = await generateText({
            model: gateway("google/gemini-3.6-flash"),
            system: ASSISTANT_SYSTEM,
            messages: [
              ...history.map((turn) => ({ role: turn.role, content: turn.content })),
              { role: "user" as const, content: transcript },
            ],
          });
          answer = text.trim();
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          console.error(`[voice] answer generation failed: ${detail}`);
          const blocked = /\b(402|403)\b|payment|credits/i.test(detail);
          return Response.json(
            {
              error: blocked
                ? "AI credits are exhausted. The app owner must add credits in Lovable before the voice assistant can work again."
                : "Could not generate an answer right now. Please try again.",
            },
            { status: blocked ? 402 : 500 },
          );
        }

        return Response.json({ transcript, answer });
      },
    },
  },
});
