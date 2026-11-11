import { createFileRoute } from "@tanstack/react-router";
import { generateText } from "ai";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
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
  "Speak simply, like talking to a farmer out loud: short sentences, no markdown, no bullet symbols, no asterisks. Keep the answer under 170 words.",
  "When selected field data is provided, assess that named field directly. Say the observation date and source (Sentinel-2, saved/modelled reading, or forecast); distinguish measured data from estimates, and state clearly when a reading is missing or old. Never invent field symptoms, soil tests, practices, certifications, or readings.",
  "For field assessments, give the main condition, one practical regenerative priority, and one relevant Good Agricultural Practices (GAP) action for export readiness. Prefer soil cover/residue retention, diverse rotations or legumes, safe mature compost, reduced tillage introduced gradually, efficient irrigation, and integrated pest management when supported by the crop and data. Do not present these as a guaranteed yield increase.",
  "For GAP/export advice, cover relevant records and traceability, approved inputs, label directions and pre-harvest intervals, worker protection, clean water, harvest hygiene, and residue limits. Exact requirements depend on crop, buyer and destination market; ask for the destination when exact compliance is requested. Never claim the farm is certified or export-compliant based on this app.",
  "Organic practices do not by themselves make a crop certified organic. Do not prescribe chemical or fertilizer doses without adequate crop, soil-test and label information; recommend local lab or qualified agronomist verification when needed.",
  "If the question is unclear, ask one short clarifying question in the same language.",
  "Advice is advisory only, not an inspection, diagnosis, export approval, or certification.",
].join(" ");

type HistoryTurn = { role: "user" | "assistant"; content: string };
const historySchema = z.array(
  z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().trim().min(1).max(2000),
  }).strict(),
).max(6);

export const Route = createFileRoute("/api/voice")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = request.headers.get("authorization");
        if (!authorization?.startsWith("Bearer ")) {
          return Response.json({ error: "Please sign in to request field-specific advice." }, { status: 401 });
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
        const userId = claimsData?.claims?.sub;
        if (claimsError || typeof userId !== "string") {
          return Response.json({ error: "Your sign-in session has expired. Please sign in again." }, { status: 401 });
        }

        let key: string;
        try {
          key = requireLovableApiKey();
        } catch {
          return Response.json({ error: "AI is not configured for this project yet." }, { status: 500 });
        }

        const form = await request.formData().catch(() => null);
        if (!form) return Response.json({ error: "Expected an audio upload." }, { status: 400 });

        const fieldIdValue = form.get("fieldId");
        const fieldId = typeof fieldIdValue === "string" ? fieldIdValue : "";
        if (fieldId && !z.string().uuid().safeParse(fieldId).success) {
          return Response.json({ error: "The selected field is invalid. Choose it again and retry." }, { status: 400 });
        }

        const audio = form.get("audio");
        const typedText = typeof form.get("text") === "string" ? (form.get("text") as string).trim() : "";
        if (typedText.length > 4000) {
          return Response.json({ error: "Please keep your question under 4,000 characters." }, { status: 400 });
        }
        let history: HistoryTurn[] = [];
        const rawHistory = form.get("history");
        if (typeof rawHistory === "string" && rawHistory) {
          try {
            const parsed = historySchema.safeParse(JSON.parse(rawHistory));
            if (!parsed.success) {
              return Response.json({ error: "Conversation history is invalid. Please start a new question." }, { status: 400 });
            }
            history = parsed.data;
          } catch {
            return Response.json({ error: "Conversation history is invalid. Please start a new question." }, { status: 400 });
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
            let safeMessage = "Could not understand the recording. Please try again.";
            try {
              const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
              safeMessage = typeof parsed.error === "string" ? parsed.error : parsed.error?.message ?? parsed.message ?? safeMessage;
            } catch {
              if (sttResponse.status === 401) safeMessage = "Speech recognition is not configured correctly.";
            }
            return Response.json(
              { error: safeMessage },
              { status: sttResponse.status },
            );
          }

          const sttJson = (await sttResponse.json()) as { text?: string };
          transcript = (sttJson.text ?? "").trim();
        }

        if (!transcript) {
          return Response.json({ error: "Nothing was heard. Please speak closer to the microphone." }, { status: 400 });
        }

        let fieldContext: Record<string, unknown> | null = null;
        if (fieldId) {
          const { data: field, error: fieldError } = await supabase
            .from("fields")
            .select("id, name, crop_type, planting_date, soil_type, area_ha, field_polygons(geojson, centroid_lat, centroid_lng)")
            .eq("id", fieldId)
            .eq("user_id", userId)
            .maybeSingle();
          if (fieldError || !field) {
            return Response.json({ error: "That field could not be found in your account." }, { status: 404 });
          }

          const polygon = Array.isArray(field.field_polygons) ? field.field_polygons[0] : field.field_polygons;
          const geojson = polygon?.geojson as { coordinates?: number[][][] } | null;
          const ring = (geojson?.coordinates?.[0] ?? [])
            .map((point) => ({ lng: Number(point[0]), lat: Number(point[1]) }))
            .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng));
          const hasBoundary = ring.length >= 3;

          const snapshotsPromise = supabase
            .from("field_index_snapshots")
            .select("captured_on, index_type, value, source")
            .eq("field_id", fieldId)
            .eq("user_id", userId)
            .order("captured_on", { ascending: false })
            .limit(120);

          const satellitePromise = hasBoundary
            ? (async () => {
                try {
                  const { fetchIndexTrend } = await import("@/lib/sentinel.server");
                  return await fetchIndexTrend(ring, 45);
                } catch (error) {
                  console.error("[voice] Sentinel field readings unavailable", error);
                  return [];
                }
              })()
            : Promise.resolve([]);
          const weatherPromise = hasBoundary && polygon?.centroid_lat != null && polygon?.centroid_lng != null
            ? (async () => {
                try {
                  const { fetchCurrentWeather, fetchForecast } = await import("@/lib/weather.server");
                  const [current, forecast] = await Promise.all([
                    fetchCurrentWeather(polygon.centroid_lat, polygon.centroid_lng),
                    fetchForecast(polygon.centroid_lat, polygon.centroid_lng, 7),
                  ]);
                  return { current, forecast };
                } catch (error) {
                  console.error("[voice] field weather unavailable", error);
                  return null;
                }
              })()
            : Promise.resolve(null);

          const [snapshotsResult, satelliteRows, weather] = await Promise.all([
            snapshotsPromise,
            satellitePromise,
            weatherPromise,
          ]);
          const cached = snapshotsResult.data ?? [];
          const cachedByType = new Map<string, { date: string; value: number; source: string | null }>();
          for (const row of cached) {
            if (!cachedByType.has(row.index_type)) {
              cachedByType.set(row.index_type, {
                date: row.captured_on,
                value: Number(row.value),
                source: row.source,
              });
            }
          }

          const satelliteByType = new Map<string, { date: string; value: number }>();
          for (const row of satelliteRows) {
            const prior = satelliteByType.get(row.index_type);
            if (!prior || row.captured_on > prior.date) {
              satelliteByType.set(row.index_type, { date: row.captured_on, value: row.value });
            }
          }
          const satelliteReadings = Object.fromEntries(
            Array.from(satelliteByType.entries()).map(([type, reading]) => [type, {
              ...reading,
              changeFromEarlierPass: (() => {
                const points = satelliteRows
                  .filter((row) => row.index_type === type && row.captured_on < reading.date)
                  .sort((a, b) => b.captured_on.localeCompare(a.captured_on));
                const previous = points[0];
                return previous ? Number((reading.value - previous.value).toFixed(3)) : null;
              })(),
            }]),
          );

          fieldContext = {
            field: {
              name: field.name,
              crop: field.crop_type,
              plantingDate: field.planting_date,
              soilType: field.soil_type,
              areaHa: field.area_ha == null ? null : Number(field.area_ha),
              boundaryAvailable: hasBoundary,
            },
            sentinel: Object.keys(satelliteReadings).length
              ? { source: "Sentinel-2 L2A", readings: satelliteReadings }
              : null,
            savedReadings: Object.fromEntries(Array.from(cachedByType.entries())),
            weather,
            dataLimits: "Sentinel readings are satellite indices, not direct nutrient, pest, disease, soil-organic-matter, or certification tests. Saved readings include their source and date. Weather is a forecast/current provider response, not a field sensor.",
          };
          if (snapshotsResult.error) console.error("[voice] saved index read failed", snapshotsResult.error.message);
        }

        const gateway = createLovableAiGatewayProvider(key);
        let answer: string;
        try {
          const { text } = await generateText({
            model: gateway("google/gemini-3.6-flash"),
            system: ASSISTANT_SYSTEM,
            messages: [
              ...history.map((turn) => ({ role: turn.role, content: turn.content })),
              {
                role: "user" as const,
                content: fieldContext
                  ? `SELECTED FIELD CONTEXT (verified server-side for this account):\n${JSON.stringify(fieldContext)}\n\nFARMER QUESTION:\n${transcript}`
                  : `No field was selected. Give general guidance only; do not claim to assess a particular field.\n\nFARMER QUESTION:\n${transcript}`,
              },
            ],
          });
          answer = text.trim();
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          console.error(`[voice] answer generation failed: ${detail}`);
          const status = typeof error === "object" && error !== null && "statusCode" in error
            ? Number(error.statusCode)
            : typeof error === "object" && error !== null && "status" in error
              ? Number(error.status)
              : 500;
          const blocked = status === 402 || status === 403;
          return Response.json(
            {
              error: blocked
                ? detail
                : status === 401
                  ? "AI service authentication is not configured correctly."
                  : "Could not generate an answer right now. Please try again.",
            },
            { status: blocked ? status : status === 401 ? 401 : 500 },
          );
        }

        return Response.json({ transcript, answer });
      },
    },
  },
});
