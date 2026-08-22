import { createFileRoute } from "@tanstack/react-router";
import { requireLovableApiKey } from "@/lib/ai-gateway.server";

// Gemini TTS handles Urdu / Sindhi / Saraiki / Punjabi script far better than browser voices.
const MODEL = "google/gemini-2.5-flash-tts";
const VOICE = "Kore";
const MAX_CHARS = 2000;

export const Route = createFileRoute("/api/speak")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let key: string;
        try {
          key = requireLovableApiKey();
        } catch {
          return Response.json({ error: "AI is not configured for this project yet." }, { status: 500 });
        }

        const body = (await request.json().catch(() => null)) as { text?: string } | null;
        const text = (body?.text ?? "").trim().slice(0, MAX_CHARS);
        if (!text) return Response.json({ error: "Nothing to speak." }, { status: 400 });

        const response = await fetch("https://ai.gateway.lovable.dev/v1/audio/speech", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: MODEL,
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: `Read this out loud clearly and calmly, like a friendly village agriculture officer talking to a farmer. Keep the original language and pronunciation: ${text}`,
                  },
                ],
              },
            ],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } },
            },
          }),
        });

        if (!response.ok) {
          const detail = await response.text().catch(() => "");
          console.error(`[speak] tts failed [${response.status}]: ${detail}`);
          if (response.status === 402 || response.status === 403) {
            return Response.json(
              {
                error:
                  "AI credits are exhausted. The app owner must add credits in Lovable before spoken replies can work again.",
              },
              { status: response.status },
            );
          }
          return Response.json(
            { error: `Voice reply unavailable (${response.status}).` },
            { status: response.status },
          );
        }

        return new Response(response.body, {
          headers: {
            "Content-Type": response.headers.get("Content-Type") ?? "audio/wav",
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
