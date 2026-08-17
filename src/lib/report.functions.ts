import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const getWeeklyReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ fieldId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { buildWeeklyReport } = await import("./weekly-report.server");
    return buildWeeklyReport(context.supabase, data.fieldId);
  });
