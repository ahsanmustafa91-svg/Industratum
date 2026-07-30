import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const uuid = z.string().uuid();

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select("*")
      .eq("id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return data;

    const { data: created, error: insertError } = await context.supabase
      .from("profiles")
      .insert({ id: context.userId })
      .select("*")
      .single();
    if (insertError) throw new Error(insertError.message);
    return created;
  });

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        full_name: z.string().max(120).nullable().optional(),
        farm_name: z.string().max(120).nullable().optional(),
        preferred_unit: z.enum(["metric", "imperial"]).optional(),
        avatar_url: z.string().url().nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: updated, error } = await context.supabase
      .from("profiles")
      .update(data)
      .eq("id", context.userId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return updated;
  });

export const getFarms = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("farms")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createFarm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().min(1).max(120),
        country: z.string().max(80).nullable().optional(),
        center_lat: z.number().min(-90).max(90).nullable().optional(),
        center_lng: z.number().min(-180).max(180).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: farm, error } = await context.supabase
      .from("farms")
      .insert({ ...data, user_id: context.userId })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return farm;
  });

export const updateFarm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: uuid,
        name: z.string().min(1).max(120).optional(),
        country: z.string().max(80).nullable().optional(),
        center_lat: z.number().min(-90).max(90).nullable().optional(),
        center_lng: z.number().min(-180).max(180).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { id, ...patch } = data;
    const { data: farm, error } = await context.supabase
      .from("farms")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return farm;
  });

/** Returns the user's default farm, creating one when they have none. */
export const ensureDefaultFarm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: existing, error } = await context.supabase
      .from("farms")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(1);
    if (error) throw new Error(error.message);
    if (existing?.length) return existing[0];

    const { data: farm, error: insertError } = await context.supabase
      .from("farms")
      .insert({ name: "My farm", user_id: context.userId })
      .select("*")
      .single();
    if (insertError) throw new Error(insertError.message);
    return farm;
  });

export const getFields = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("fields")
      .select("*, field_polygons(geojson, area_ha, centroid_lat, centroid_lng)")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const getField = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ fieldId: uuid }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: field, error } = await context.supabase
      .from("fields")
      .select("*, field_polygons(geojson, area_ha, centroid_lat, centroid_lng)")
      .eq("id", data.fieldId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return field;
  });

const polygonSchema = z.object({
  type: z.literal("Polygon"),
  coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))).min(1),
});

export const createField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        name: z.string().min(1).max(120),
        crop_type: z.string().max(60).nullable().optional(),
        planting_date: z.string().nullable().optional(),
        soil_type: z.string().max(60).nullable().optional(),
        notes: z.string().max(2000).nullable().optional(),
        farm_id: uuid.optional(),
        polygon: polygonSchema,
        area_ha: z.number().positive(),
        centroid_lat: z.number().min(-90).max(90),
        centroid_lng: z.number().min(-180).max(180),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    let farmId = data.farm_id;
    if (!farmId) {
      const { data: farms, error: farmError } = await context.supabase
        .from("farms")
        .select("id")
        .order("created_at", { ascending: true })
        .limit(1);
      if (farmError) throw new Error(farmError.message);
      if (farms?.length) {
        farmId = farms[0].id;
      } else {
        const { data: farm, error: createError } = await context.supabase
          .from("farms")
          .insert({
            name: "My farm",
            user_id: context.userId,
            center_lat: data.centroid_lat,
            center_lng: data.centroid_lng,
          })
          .select("id")
          .single();
        if (createError) throw new Error(createError.message);
        farmId = farm.id;
      }
    }

    const { data: field, error } = await context.supabase
      .from("fields")
      .insert({
        user_id: context.userId,
        farm_id: farmId,
        name: data.name,
        crop_type: data.crop_type ?? null,
        planting_date: data.planting_date || null,
        soil_type: data.soil_type ?? null,
        notes: data.notes ?? null,
        area_ha: data.area_ha,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    const { error: polygonError } = await context.supabase.from("field_polygons").insert({
      user_id: context.userId,
      field_id: field.id,
      geojson: data.polygon,
      area_ha: data.area_ha,
      centroid_lat: data.centroid_lat,
      centroid_lng: data.centroid_lng,
    });
    if (polygonError) throw new Error(polygonError.message);

    return field;
  });

export const updateField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: uuid,
        name: z.string().min(1).max(120).optional(),
        crop_type: z.string().max(60).nullable().optional(),
        planting_date: z.string().nullable().optional(),
        soil_type: z.string().max(60).nullable().optional(),
        notes: z.string().max(2000).nullable().optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { id, ...patch } = data;
    const { data: field, error } = await context.supabase
      .from("fields")
      .update({ ...patch, planting_date: patch.planting_date || null })
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return field;
  });

export const deleteField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ fieldId: uuid }).parse(input))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("fields").delete().eq("id", data.fieldId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const saveFieldPolygon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        fieldId: uuid,
        polygon: polygonSchema,
        area_ha: z.number().positive(),
        centroid_lat: z.number().min(-90).max(90),
        centroid_lng: z.number().min(-180).max(180),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase.from("field_polygons").upsert(
      {
        user_id: context.userId,
        field_id: data.fieldId,
        geojson: data.polygon,
        area_ha: data.area_ha,
        centroid_lat: data.centroid_lat,
        centroid_lng: data.centroid_lng,
      },
      { onConflict: "field_id" },
    );
    if (error) throw new Error(error.message);

    const { error: fieldError } = await context.supabase
      .from("fields")
      .update({ area_ha: data.area_ha })
      .eq("id", data.fieldId);
    if (fieldError) throw new Error(fieldError.message);
    return { ok: true };
  });

export const getFieldPolygon = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ fieldId: uuid }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: polygon, error } = await context.supabase
      .from("field_polygons")
      .select("*")
      .eq("field_id", data.fieldId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return polygon;
  });
