import { generateText, Output, NoObjectGeneratedError } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  AGRONOMY_MODEL,
  createLovableAiGatewayProvider,
  requireLovableApiKey,
} from "./ai-gateway.server";
import { buildFieldContext } from "./ai-agronomy.server";

type Client = SupabaseClient<Database>;

export const weeklyReportSchema = z.object({
  headline: z.string(),
  overview: z.string(),
  crop_stage: z.string(),
  weather_outlook: z.string(),
  index_reading: z.string(),
  suggestions: z.array(
    z.object({
      title: z.string(),
      detail: z.string(),
      priority: z.string(),
      when: z.string(),
    }),
  ),
  irrigation_plan: z.string(),
  fertilizer_plan: z.string(),
  risks: z.array(z.object({ risk: z.string(), likelihood: z.string(), action: z.string() })),
  watchlist: z.string(),
});

export type WeeklyReportAdvice = z.infer<typeof weeklyReportSchema>;

const SYSTEM_PROMPT =
  "You are a senior agronomist writing a weekly field report for a working farmer. " +
  "You read modelled vegetation indices, agro-climate data and the 7-day forecast. " +
  "Be concrete, quantitative and metric. Never invent observations unsupported by the data. " +
  "Write plainly; the reader is a farmer, not a scientist. Advice is advisory only.";

const FALLBACK: WeeklyReportAdvice = {
  headline: "Weekly report unavailable",
  overview: "The model could not produce a report right now. Try again shortly.",
  crop_stage: "Unknown",
  weather_outlook: "",
  index_reading: "",
  suggestions: [],
  irrigation_plan: "",
  fertilizer_plan: "",
  risks: [],
  watchlist: "",
};

async function runStructured(prompt: string): Promise<WeeklyReportAdvice> {
  const gateway = createLovableAiGatewayProvider(requireLovableApiKey(), undefined, {
    structuredOutputs: true,
  });
  try {
    const { output } = await generateText({
      model: gateway(AGRONOMY_MODEL),
      system: SYSTEM_PROMPT,
      prompt,
      output: Output.object({ schema: weeklyReportSchema }),
      providerOptions: { lovable: { reasoningEffort: "none" } },
    });
    return output as WeeklyReportAdvice;
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error)) {
      try {
        return weeklyReportSchema.parse(JSON.parse(error.text ?? ""));
      } catch {
        return FALLBACK;
      }
    }
    throw error;
  }
}

export type WeeklyReport = {
  generatedAt: string;
  weekStart: string;
  weekEnd: string;
  field: {
    id: string;
    name: string;
    cropType: string | null;
    soilType: string | null;
    areaHa: number | null;
    growthStagePct: number;
  };
  weather: {
    days: Array<{
      date: string;
      tempMaxC: number | null;
      tempMinC: number | null;
      precipitationMm: number | null;
      humidityPct: number | null;
      windKph: number | null;
      condition?: string | null;
    }>;
    totalRainMm: number;
    maxTempC: number | null;
    minTempC: number | null;
  };
  indices: Array<{ type: string; value: number; changeVsLastWeek: number | null }>;
  advice: WeeklyReportAdvice;
};

export async function buildWeeklyReport(supabase: Client, fieldId: string): Promise<WeeklyReport> {
  const ctx = await buildFieldContext(supabase, fieldId);

  const forecast = ctx.weather.forecast.slice(0, 7);
  const days = forecast.map((day) => ({
    date: day.date,
    tempMaxC: day.tempMaxC ?? null,
    tempMinC: day.tempMinC ?? null,
    precipitationMm: day.precipitationMm ?? null,
    humidityPct: day.humidityPct ?? null,
    windKph: day.windKph ?? null,
    condition: (day as { condition?: string | null }).condition ?? null,
  }));
  const totalRainMm = days.reduce((sum, day) => sum + (day.precipitationMm ?? 0), 0);
  const maxes = days.map((d) => d.tempMaxC).filter((v): v is number => v != null);
  const mins = days.map((d) => d.tempMinC).filter((v): v is number => v != null);

  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  const { data: previous } = await supabase
    .from("field_index_snapshots")
    .select("captured_on, index_type, value")
    .eq("field_id", fieldId)
    .lte("captured_on", weekAgo)
    .order("captured_on", { ascending: false })
    .limit(60);

  const previousByType = new Map<string, number>();
  for (const row of previous ?? []) {
    if (!previousByType.has(row.index_type)) previousByType.set(row.index_type, Number(row.value));
  }

  const indices = Object.entries(ctx.indices)
    .filter(([, value]) => typeof value === "number")
    .map(([type, value]) => {
      const before = previousByType.get(type);
      return {
        type,
        value: Number(value),
        changeVsLastWeek: before == null ? null : Number((Number(value) - before).toFixed(3)),
      };
    });

  const today = new Date();
  const weekEnd = new Date(today.getTime() + 6 * 86400000);

  const advice = await runStructured(
    `Write this week's field report. Cover: what the vegetation indices say and how they moved versus last week, ` +
      `the coming 7-day weather outlook, 3-5 prioritised suggestions (priority = High, Medium or Low; when = a day or day range this week), ` +
      `an irrigation plan with millimetres for the week, a fertilizer plan, and 2-3 risks with likelihood and action. ` +
      `Keep each text field under 400 characters.\n\nINDEX CHANGE VS LAST WEEK:\n${JSON.stringify(indices)}\n\nWEEK RAIN TOTAL MM: ${totalRainMm.toFixed(1)}\n\nFIELD DATA:\n${JSON.stringify(ctx, null, 2)}`,
  );

  return {
    generatedAt: new Date().toISOString(),
    weekStart: today.toISOString().slice(0, 10),
    weekEnd: weekEnd.toISOString().slice(0, 10),
    field: {
      id: ctx.field.id,
      name: ctx.field.name,
      cropType: ctx.field.cropType,
      soilType: ctx.field.soilType,
      areaHa: ctx.field.areaHa,
      growthStagePct: ctx.field.growthStagePct,
    },
    weather: {
      days,
      totalRainMm: Number(totalRainMm.toFixed(1)),
      maxTempC: maxes.length ? Math.max(...maxes) : null,
      minTempC: mins.length ? Math.min(...mins) : null,
    },
    indices,
    advice,
  };
}
