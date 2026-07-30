import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const uuid = z.string().uuid();

/** Current conditions + 7-day forecast for a field, cached daily. */
export const getWeatherForField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ fieldId: uuid }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: polygon, error } = await context.supabase
      .from("field_polygons")
      .select("centroid_lat, centroid_lng")
      .eq("field_id", data.fieldId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!polygon?.centroid_lat || !polygon?.centroid_lng) {
      throw new Error("This field has no boundary yet, so weather cannot be located.");
    }

    const { fetchCurrentWeather, fetchForecast } = await import("./weather.server");
    const [current, forecast] = await Promise.all([
      fetchCurrentWeather(polygon.centroid_lat, polygon.centroid_lng),
      fetchForecast(polygon.centroid_lat, polygon.centroid_lng, 7),
    ]);

    const today = forecast[0];
    if (today?.date) {
      const { error: cacheError } = await context.supabase.from("weather_snapshots").upsert(
        {
          user_id: context.userId,
          field_id: data.fieldId,
          captured_on: today.date,
          temp_max_c: today.tempMaxC,
          temp_min_c: today.tempMinC,
          precipitation_mm: today.precipitationMm,
          humidity_pct: today.humidityPct ?? current.humidityPct,
          wind_kph: today.windKph ?? current.windKph,
          payload: { current, forecast },
        },
        { onConflict: "field_id,captured_on" },
      );
      if (cacheError) console.error("[weather] cache failed", cacheError.message);
    }

    return { current, forecast };
  });

/** Computes and stores all vegetation/soil indices for a field on a date. */
export const computeFieldIndices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        fieldId: uuid,
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: field, error } = await context.supabase
      .from("fields")
      .select("id, crop_type, planting_date, field_polygons(centroid_lat, centroid_lng)")
      .eq("id", data.fieldId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const polygon = Array.isArray(field?.field_polygons)
      ? field?.field_polygons[0]
      : field?.field_polygons;
    if (!polygon?.centroid_lat || !polygon?.centroid_lng) {
      throw new Error("Draw the field boundary first — indices need a location.");
    }

    const { clampObservableDate, fetchPowerDaily, computeIndicesFromClimate } = await import(
      "./indices.server"
    );
    const capturedOn = clampObservableDate(data.date ?? new Date().toISOString().slice(0, 10));
    const power = await fetchPowerDaily(polygon.centroid_lat, polygon.centroid_lng, capturedOn);
    const indices = computeIndicesFromClimate(power, {
      cropType: field?.crop_type ?? null,
      plantingDate: field?.planting_date ?? null,
      date: capturedOn,
    });

    const rows = (["NDVI", "EVI", "SAVI", "NDRE", "GNDVI", "SOIL"] as const).map((type) => ({
      user_id: context.userId,
      field_id: data.fieldId,
      captured_on: capturedOn,
      index_type: type,
      value: indices[type],
      source: "modelled:nasa-power",
      metadata: indices.climate,
    }));

    const { error: upsertError } = await context.supabase
      .from("field_index_snapshots")
      .upsert(rows, { onConflict: "field_id,captured_on,index_type" });
    if (upsertError) throw new Error(upsertError.message);

    return { capturedOn, indices };
  });

export const getFieldIndexHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ fieldId: uuid, days: z.number().int().min(7).max(365).default(120) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const since = new Date(Date.now() - data.days * 86400000).toISOString().slice(0, 10);
    const { data: rows, error } = await context.supabase
      .from("field_index_snapshots")
      .select("captured_on, index_type, value, metadata")
      .eq("field_id", data.fieldId)
      .gte("captured_on", since)
      .order("captured_on", { ascending: true });
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Latest NDVI per field for dashboard/analytics summaries. */
export const getLatestIndices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("field_index_snapshots")
      .select("field_id, captured_on, index_type, value")
      .order("captured_on", { ascending: false })
      .limit(1000);
    if (error) throw new Error(error.message);

    const latest = new Map<string, { field_id: string; captured_on: string; value: number }>();
    for (const row of data ?? []) {
      if (row.index_type !== "NDVI") continue;
      if (!latest.has(row.field_id)) {
        latest.set(row.field_id, {
          field_id: row.field_id,
          captured_on: row.captured_on,
          value: Number(row.value),
        });
      }
    }
    return Array.from(latest.values());
  });

/** Refreshes indices for every field the signed-in user owns. */
export const refreshAllFieldIndices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: fields, error } = await context.supabase
      .from("fields")
      .select("id, crop_type, planting_date, field_polygons(centroid_lat, centroid_lng)");
    if (error) throw new Error(error.message);

    const { clampObservableDate, fetchPowerDaily, computeIndicesFromClimate } = await import(
      "./indices.server"
    );
    const capturedOn = clampObservableDate(new Date().toISOString().slice(0, 10));
    let refreshed = 0;

    for (const field of fields ?? []) {
      const polygon = Array.isArray(field.field_polygons)
        ? field.field_polygons[0]
        : field.field_polygons;
      if (!polygon?.centroid_lat || !polygon?.centroid_lng) continue;
      try {
        const power = await fetchPowerDaily(polygon.centroid_lat, polygon.centroid_lng, capturedOn);
        const indices = computeIndicesFromClimate(power, {
          cropType: field.crop_type,
          plantingDate: field.planting_date,
          date: capturedOn,
        });
        const rows = (["NDVI", "EVI", "SAVI", "NDRE", "GNDVI", "SOIL"] as const).map((type) => ({
          user_id: context.userId,
          field_id: field.id,
          captured_on: capturedOn,
          index_type: type,
          value: indices[type],
          source: "modelled:nasa-power",
          metadata: indices.climate,
        }));
        await context.supabase
          .from("field_index_snapshots")
          .upsert(rows, { onConflict: "field_id,captured_on,index_type" });
        refreshed += 1;
      } catch (cause) {
        console.error("[indices] refresh failed for field", field.id, cause);
      }
    }

    return { refreshed, capturedOn };
  });
