import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const uuid = z.string().uuid();
const fieldInput = (input: unknown) => z.object({ fieldId: uuid }).parse(input);

export const predictDisease = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(fieldInput)
  .handler(async ({ context, data }) => {
    const { buildFieldContext, predictDiseaseWithAI } = await import("./ai-agronomy.server");
    const ctx = await buildFieldContext(context.supabase, data.fieldId);
    const result = await predictDiseaseWithAI(ctx);
    const { error } = await context.supabase.from("ai_recommendations").insert({
      user_id: context.userId,
      field_id: data.fieldId,
      kind: "disease",
      payload: result,
      model: "lovable-ai",
    });
    if (error) console.error("[ai] store disease failed", error.message);
    return result;
  });

export const recommendCrop = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(fieldInput)
  .handler(async ({ context, data }) => {
    const { buildFieldContext, recommendCropWithAI } = await import("./ai-agronomy.server");
    const ctx = await buildFieldContext(context.supabase, data.fieldId);
    const result = await recommendCropWithAI(ctx);
    const { error } = await context.supabase.from("ai_recommendations").insert({
      user_id: context.userId,
      field_id: data.fieldId,
      kind: "crop",
      payload: result,
      model: "lovable-ai",
    });
    if (error) console.error("[ai] store crop failed", error.message);
    return result;
  });

export const recommendFertilizerAndIrrigation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(fieldInput)
  .handler(async ({ context, data }) => {
    const { buildFieldContext, recommendInputsWithAI } = await import("./ai-agronomy.server");
    const ctx = await buildFieldContext(context.supabase, data.fieldId);
    const result = await recommendInputsWithAI(ctx);
    const { error } = await context.supabase.from("ai_recommendations").insert({
      user_id: context.userId,
      field_id: data.fieldId,
      kind: "inputs",
      payload: result,
      model: "lovable-ai",
    });
    if (error) console.error("[ai] store inputs failed", error.message);
    return result;
  });

export const getRecommendations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ fieldId: uuid.optional(), limit: z.number().int().min(1).max(100).default(50) }).parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    let query = context.supabase
      .from("ai_recommendations")
      .select("id, field_id, kind, payload, created_at, fields(name, crop_type)")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.fieldId) query = query.eq("field_id", data.fieldId);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });
