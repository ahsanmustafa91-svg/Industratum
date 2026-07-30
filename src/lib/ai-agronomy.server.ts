import { generateText, Output, NoObjectGeneratedError } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { AGRONOMY_MODEL, createLovableAiGatewayProvider, requireLovableApiKey } from "./ai-gateway.server";
import { fetchCurrentWeather, fetchForecast } from "./weather.server";
import { clampObservableDate, computeIndicesFromClimate, fetchPowerDaily, growthFraction } from "./indices.server";

type Client = SupabaseClient<Database>;

export type FieldContext = {
  field: {
    id: string;
    name: string;
    cropType: string | null;
    plantingDate: string | null;
    soilType: string | null;
    areaHa: number | null;
    growthStagePct: number;
  };
  location: { lat: number; lng: number };
  indices: Record<string, number>;
  climate: Record<string, number>;
  ndviTrend: Array<{ date: string; value: number }>;
  weather: {
    current: Awaited<ReturnType<typeof fetchCurrentWeather>> | null;
    forecast: Awaited<ReturnType<typeof fetchForecast>>;
  };
};

export async function buildFieldContext(supabase: Client, fieldId: string): Promise<FieldContext> {
  const { data: field, error } = await supabase
    .from("fields")
    .select("id, name, crop_type, planting_date, soil_type, area_ha, field_polygons(centroid_lat, centroid_lng)")
    .eq("id", fieldId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!field) throw new Error("Field not found.");

  const polygon = Array.isArray(field.field_polygons) ? field.field_polygons[0] : field.field_polygons;
  if (!polygon?.centroid_lat || !polygon?.centroid_lng) {
    throw new Error("Draw the field boundary before generating advice.");
  }
  const lat = polygon.centroid_lat;
  const lng = polygon.centroid_lng;

  const capturedOn = clampObservableDate(new Date().toISOString().slice(0, 10));
  const power = await fetchPowerDaily(lat, lng, capturedOn);
  const computed = computeIndicesFromClimate(power, {
    cropType: field.crop_type,
    plantingDate: field.planting_date,
    date: capturedOn,
  });

  const { data: history } = await supabase
    .from("field_index_snapshots")
    .select("captured_on, value")
    .eq("field_id", fieldId)
    .eq("index_type", "NDVI")
    .order("captured_on", { ascending: true })
    .limit(60);

  let weather: FieldContext["weather"] = { current: null, forecast: [] };
  try {
    const [current, forecast] = await Promise.all([
      fetchCurrentWeather(lat, lng),
      fetchForecast(lat, lng, 7),
    ]);
    weather = { current, forecast };
  } catch (cause) {
    console.error("[ai] weather unavailable", cause);
  }

  const { climate, ...indices } = computed;

  return {
    field: {
      id: field.id,
      name: field.name,
      cropType: field.crop_type,
      plantingDate: field.planting_date,
      soilType: field.soil_type,
      areaHa: field.area_ha == null ? null : Number(field.area_ha),
      growthStagePct: Math.round(
        growthFraction({ cropType: field.crop_type, plantingDate: field.planting_date, date: capturedOn }) * 100,
      ),
    },
    location: { lat, lng },
    indices: indices as unknown as Record<string, number>,
    climate: climate as unknown as Record<string, number>,
    ndviTrend: (history ?? []).map((row) => ({ date: row.captured_on, value: Number(row.value) })),
    weather,
  };
}

const SYSTEM_PROMPT =
  "You are an experienced agronomist. You read satellite-derived vegetation indices, " +
  "modelled agro-climate data and weather forecasts, and give practical, field-level advice. " +
  "Be specific and quantitative, use metric units, and never invent observations that are not " +
  "supported by the supplied data. Advice is advisory only and must not read as a guarantee.";

async function runStructured<T>(schema: z.ZodType<T>, prompt: string, fallback: T): Promise<T> {
  const gateway = createLovableAiGatewayProvider(requireLovableApiKey(), undefined, {
    structuredOutputs: true,
  });

  try {
    const { output } = await generateText({
      model: gateway(AGRONOMY_MODEL),
      system: SYSTEM_PROMPT,
      prompt,
      output: Output.object({ schema }),
      providerOptions: { lovable: { reasoningEffort: "none" } },
    });
    return output as T;
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error)) {
      try {
        return schema.parse(JSON.parse(error.text ?? ""));
      } catch {
        return fallback;
      }
    }
    throw error;
  }
}

function contextBlock(ctx: FieldContext) {
  return JSON.stringify(ctx, null, 2);
}

export const diseaseSchema = z.object({
  risk_score: z.number(),
  risk_level: z.string(),
  summary: z.string(),
  diseases: z.array(
    z.object({
      name: z.string(),
      likelihood_pct: z.number(),
      drivers: z.string(),
      mitigation: z.string(),
    }),
  ),
  scouting_advice: z.string(),
});

export const cropSchema = z.object({
  summary: z.string(),
  crops: z.array(
    z.object({
      crop: z.string(),
      suitability_pct: z.number(),
      rationale: z.string(),
      considerations: z.string(),
    }),
  ),
  rotation_note: z.string(),
});

export const inputsSchema = z.object({
  summary: z.string(),
  growth_stage: z.string(),
  fertilizer: z.array(
    z.object({
      product: z.string(),
      nutrient: z.string(),
      rate: z.string(),
      timing: z.string(),
      method: z.string(),
    }),
  ),
  irrigation: z.object({
    recommendation: z.string(),
    weekly_volume_mm: z.number(),
    schedule: z.string(),
    notes: z.string(),
  }),
  cautions: z.string(),
});

export type DiseaseResult = z.infer<typeof diseaseSchema>;
export type CropResult = z.infer<typeof cropSchema>;
export type InputsResult = z.infer<typeof inputsSchema>;

export function predictDiseaseWithAI(ctx: FieldContext) {
  return runStructured<DiseaseResult>(
    diseaseSchema,
    `Assess disease risk for this field. Return risk_score between 0 and 100, a risk_level of Low, Moderate, High or Severe, and exactly 3 likely diseases with likelihood_pct values. Keep each text field under 400 characters.\n\nFIELD DATA:\n${contextBlock(ctx)}`,
    {
      risk_score: 0,
      risk_level: "Unknown",
      summary: "The model could not produce a reliable assessment. Try again shortly.",
      diseases: [],
      scouting_advice: "Scout the field manually until an assessment is available.",
    },
  );
}

export function recommendCropWithAI(ctx: FieldContext) {
  return runStructured<CropResult>(
    cropSchema,
    `Recommend the 3 best next crops for this field, considering climate, soil, current crop and rotation. suitability_pct is 0-100. Keep each text field under 400 characters.\n\nFIELD DATA:\n${contextBlock(ctx)}`,
    {
      summary: "The model could not produce recommendations. Try again shortly.",
      crops: [],
      rotation_note: "",
    },
  );
}

export function recommendInputsWithAI(ctx: FieldContext) {
  return runStructured<InputsResult>(
    inputsSchema,
    `Give a fertilizer plan (2-4 entries) and an irrigation plan for this field based on growth stage, NDVI trend, soil index and the 7-day forecast. weekly_volume_mm is millimetres per week. Keep each text field under 400 characters.\n\nFIELD DATA:\n${contextBlock(ctx)}`,
    {
      summary: "The model could not produce a plan. Try again shortly.",
      growth_stage: "Unknown",
      fertilizer: [],
      irrigation: { recommendation: "", weekly_volume_mm: 0, schedule: "", notes: "" },
      cautions: "",
    },
  );
}
