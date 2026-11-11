import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireLovableApiKey } from "@/lib/ai-gateway.server";

// Gemini TTS handles Urdu / Sindhi / Saraiki / Punjabi script far better than browser voices.
const MODEL = "google/gemini-2.5-flash-tts";
const VOICE = "Kore";
const MAX_CHARS = 2000;

export const Route = createFileRoute("/api/speak")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = request.headers.get("authorization");
        if (!authorization?.startsWith("Bearer ")) {
          return Response.json({ error: "Please sign in to request a spoken reply." }, { status: 401 });
        }
        const token = authorization.slice("Bearer ".length).trim();
        const supabaseUrl = process.env["SUPABASE_URL"];
        const supabaseKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
        if (!token || !supabaseUrl || !supabaseKey) {
          return Response.json({ error: "Your sign-in session could not be verified. Please sign in again." }, { status: 401 });
        }
        const supabase = createClient(supabaseUrl, supabaseKey, {
          global: { headers: { Authorization: authorization } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token);
        if (claimsError || typeof claimsData?.claims?.sub !== "string") {
          return Response.json({ error: "Your sign-in session has expired. Please sign in again." }, { status: 401 });
        }

        let key: string;
        try {
          key = requireLovableApiKey();
        } catch {
          return Response.json({ error: "AI is not configured for this project yet." }, { status: 500 });
        }

        const body = await request.json().catch(() => null);
        const parsed = z.object({ text: z.string().trim().min(1).max(MAX_CHARS) }).strict().safeParse(body);
        if (!parsed.success) return Response.json({ error: "Spoken replies must contain 1–2,000 characters." }, { status: 400 });
        const text = parsed.data.text;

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
