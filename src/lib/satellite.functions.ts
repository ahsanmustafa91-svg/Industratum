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
  image: string; // data URL: R = NDVI, G = NDMI (both scaled -1..1 → 0..255), A = valid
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
