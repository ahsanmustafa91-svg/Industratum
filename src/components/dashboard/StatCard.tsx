import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: "default" | "crop" | "sky" | "warning" | "success";
}) {
  const toneClass = {
    default: "bg-secondary text-secondary-foreground",
    crop: "bg-farm-crop/15 text-farm-crop",
    sky: "bg-farm-sky/15 text-farm-sky",
    warning: "bg-farm-warning/20 text-farm-warning",
    success: "bg-farm-success/15 text-farm-success",
  }[tone];

  return (
    <Card className="surface-card border-0">
      <CardContent className="flex items-start gap-3 p-5">
        {icon && <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", toneClass)}>{icon}</span>}
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="font-display text-2xl font-semibold leading-tight">{value}</p>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}
