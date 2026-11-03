import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const ringSchema = z
  .array(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }))
  .min(3)
  .max(500);

export type SatelliteScene = {
  date: string;
  cloudCover: number | null;
  image: string; // data URL: R = NDVI, G = NDMI, B = NDRE (scaled -1..1 → 0..255), A = 0 invalid else 128 + SOM proxy*127
  bounds: { north: number; south: number; east: number; west: number };
};

/** Fetches the latest clear Sentinel-2 scene for a field, encoded as NDVI + moisture. */
export const getSatelliteScene = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ ring: ringSchema }).parse(input))
  .handler(async ({ data }): Promise<SatelliteScene | null> => {
    const { fetchLatestScene } = await import("./sentinel.server");
    return fetchLatestScene(data.ring);
  });

export type TrueColorScene = {
  date: string;
  cloudCover: number | null;
  image: string; // true-colour PNG of the field and its surroundings, transparent where cloudy
  bounds: { north: number; south: number; east: number; west: number };
};

/** Fetches the latest clear Sentinel-2 true-colour photo (field + surroundings). */
export const getSatelliteTrueColor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ ring: ringSchema }).parse(input))
  .handler(async ({ data }): Promise<TrueColorScene | null> => {
    const { fetchTrueColorScene } = await import("./sentinel.server");
    return fetchTrueColorScene(data.ring);
  });

/** Real per-pass mean indices over the field from Sentinel-2 (cloud-masked). */
export const getSatelliteTrend = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ ring: ringSchema, days: z.number().int().min(10).max(365).default(120) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { fetchIndexTrend } = await import("./sentinel.server");
    return fetchIndexTrend(data.ring, data.days);
  });
