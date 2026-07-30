import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Brain, Bug, Droplets, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { predictDisease, recommendCrop, recommendFertilizerAndIrrigation } from "@/lib/ai.functions";
import type { CropResult, DiseaseResult, InputsResult } from "@/lib/ai-types";

function Panel({
  icon,
  title,
  description,
  action,
  pending,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action: () => void;
  pending: boolean;
  children?: React.ReactNode;
}) {
  return (
    <Card className="surface-card border-0">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              {icon}
              {title}
            </CardTitle>
            <CardDescription className="mt-1">{description}</CardDescription>
          </div>
          <Button size="sm" variant="secondary" onClick={action} disabled={pending}>
            {pending ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Sparkles className="mr-1.5 size-4" />}
            Analyze
          </Button>
        </div>
      </CardHeader>
      {children && <CardContent className="space-y-3 text-sm">{children}</CardContent>}
    </Card>
  );
}

export function AiPanels({ fieldId }: { fieldId: string }) {
  const runDisease = useServerFn(predictDisease);
  const runCrop = useServerFn(recommendCrop);
  const runInputs = useServerFn(recommendFertilizerAndIrrigation);

  const disease = useMutation<DiseaseResult>({
    mutationFn: () => runDisease({ data: { fieldId } }),
    onError: (error: Error) => toast.error(error.message),
  });
  const crop = useMutation<CropResult>({
    mutationFn: () => runCrop({ data: { fieldId } }),
    onError: (error: Error) => toast.error(error.message),
  });
  const inputs = useMutation<InputsResult>({
    mutationFn: () => runInputs({ data: { fieldId } }),
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="grid gap-4">
      <Panel
        icon={<Bug className="size-4 text-farm-warning" />}
        title="Disease risk"
        description="Weather-driven disease pressure and scouting priorities."
        action={() => disease.mutate()}
        pending={disease.isPending}
      >
        {disease.data && (
          <>
            <div className="flex items-center gap-2">
              <Badge variant="secondary">
                Risk {Math.round(disease.data.risk_score)} · {disease.data.risk_level}
              </Badge>
            </div>
            <p className="text-muted-foreground">{disease.data.summary}</p>
            <ul className="space-y-2">
              {disease.data.diseases.map((item) => (
                <li key={item.name} className="rounded-lg bg-secondary/60 p-3">
                  <p className="font-medium">
                    {item.name} · {Math.round(item.likelihood_pct)}%
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.drivers}</p>
                  <p className="mt-1 text-xs">{item.mitigation}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{disease.data.scouting_advice}</p>
          </>
        )}
      </Panel>

      <Panel
        icon={<Brain className="size-4 text-farm-crop" />}
        title="Crop recommendation"
        description="Best-fit crops for this field's soil, climate and history."
        action={() => crop.mutate()}
        pending={crop.isPending}
      >
        {crop.data && (
          <>
            <p className="text-muted-foreground">{crop.data.summary}</p>
            <ul className="space-y-2">
              {crop.data.crops.map((item) => (
                <li key={item.crop} className="rounded-lg bg-secondary/60 p-3">
                  <p className="font-medium">
                    {item.crop} · {Math.round(item.suitability_pct)}% suitable
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{item.rationale}</p>
                  <p className="mt-1 text-xs">{item.considerations}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{crop.data.rotation_note}</p>
          </>
        )}
      </Panel>

      <Panel
        icon={<Droplets className="size-4 text-farm-sky" />}
        title="Fertilizer & irrigation"
        description="Nutrient plan and watering schedule for the current stage."
        action={() => inputs.mutate()}
        pending={inputs.isPending}
      >
        {inputs.data && (
          <>
            <Badge variant="secondary">Stage · {inputs.data.growth_stage}</Badge>
            <p className="text-muted-foreground">{inputs.data.summary}</p>
            <ul className="space-y-2">
              {inputs.data.fertilizer.map((item, index) => (
                <li key={`${item.product}-${index}`} className="rounded-lg bg-secondary/60 p-3">
                  <p className="font-medium">
                    {item.product} · {item.nutrient}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.rate} · {item.timing} · {item.method}
                  </p>
                </li>
              ))}
            </ul>
            <div className="rounded-lg bg-farm-sky/10 p-3">
              <p className="font-medium">
                Irrigation · {inputs.data.irrigation.weekly_volume_mm} mm / week
              </p>
              <p className="mt-1 text-xs">{inputs.data.irrigation.recommendation}</p>
              <p className="mt-1 text-xs text-muted-foreground">{inputs.data.irrigation.schedule}</p>
              <p className="mt-1 text-xs text-muted-foreground">{inputs.data.irrigation.notes}</p>
            </div>
            <p className="text-xs text-muted-foreground">{inputs.data.cautions}</p>
          </>
        )}
      </Panel>
    </div>
  );
}
