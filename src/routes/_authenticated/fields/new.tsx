import { createFileRoute, useRouter } from "@tanstack/react-router";
import { ClientOnly } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { lazy, Suspense, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CROP_TYPES, SOIL_TYPES } from "@/lib/crops";
import { formatHa, ringToGeoJSON, type LatLng } from "@/lib/geo";
import { createField } from "@/lib/farm.functions";
import { computeFieldIndices } from "@/lib/agro.functions";

const FieldMap = lazy(() => import("@/components/map/FieldMap"));

export const Route = createFileRoute("/_authenticated/fields/new")({
  head: () => ({
    meta: [
      { title: "Add a field — Industratum Global" },
      { name: "description", content: "Draw a field boundary on the satellite map and save crop, soil and planting details." },
      { property: "og:title", content: "Add a field — Industratum Global" },
      { property: "og:description", content: "Draw a field boundary on the satellite map and save crop details." },
    ],
  }),
  component: NewFieldPage,
});

function NewFieldPage() {
  const router = useRouter();
  const create = useServerFn(createField);
  const computeIndices = useServerFn(computeFieldIndices);

  const [name, setName] = useState("");
  const [cropType, setCropType] = useState<string>("");
  const [soilType, setSoilType] = useState<string>("");
  const [plantingDate, setPlantingDate] = useState("");
  const [notes, setNotes] = useState("");
  const [shape, setShape] = useState<{ ring: LatLng[]; areaHa: number; centroid: LatLng } | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      if (!shape) throw new Error("Draw the field boundary first.");
      const field = await create({
        data: {
          name: name.trim(),
          crop_type: cropType || null,
          soil_type: soilType || null,
          planting_date: plantingDate || null,
          notes: notes.trim() || null,
          polygon: ringToGeoJSON(shape.ring),
          area_ha: Number(shape.areaHa.toFixed(4)),
          centroid_lat: shape.centroid.lat,
          centroid_lng: shape.centroid.lng,
        },
      });
      try {
        await computeIndices({ data: { fieldId: field.id } });
      } catch (cause) {
        console.error("[fields] initial index computation failed", cause);
      }
      return field;
    },
    onSuccess: (field) => {
      toast.success(`${field.name} saved`);
      router.navigate({ to: "/fields/$fieldId", params: { fieldId: field.id } });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const canSave = Boolean(name.trim()) && Boolean(shape) && !save.isPending;

  return (
    <DashboardShell title="Add a field" description="Draw the boundary, then describe the crop">
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="surface-card border-0">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Boundary</CardTitle>
          </CardHeader>
          <CardContent>
            <ClientOnly fallback={<Skeleton className="h-[420px] w-full" />}>
              <Suspense fallback={<Skeleton className="h-[420px] w-full" />}>
                <FieldMap editable onChange={setShape} />
              </Suspense>
            </ClientOnly>
            <p className="mt-3 text-sm text-muted-foreground">
              {shape
                ? `Boundary captured · ${formatHa(shape.areaHa)} · ${shape.ring.length} corners`
                : "Press “Draw boundary”, tap each corner of the field, then press Finish."}
            </p>
          </CardContent>
        </Card>

        <Card className="surface-card border-0">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Field details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="field-name">Field name</Label>
              <Input
                id="field-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="North paddock"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Crop</Label>
              <Select value={cropType} onValueChange={setCropType}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a crop" />
                </SelectTrigger>
                <SelectContent>
                  {CROP_TYPES.map((crop) => (
                    <SelectItem key={crop} value={crop}>
                      {crop}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Soil type</Label>
              <Select value={soilType} onValueChange={setSoilType}>
                <SelectTrigger>
                  <SelectValue placeholder="Select soil type" />
                </SelectTrigger>
                <SelectContent>
                  {SOIL_TYPES.map((soil) => (
                    <SelectItem key={soil} value={soil}>
                      {soil}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="planting-date">Planting date</Label>
              <Input
                id="planting-date"
                type="date"
                value={plantingDate}
                onChange={(event) => setPlantingDate(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notes">Notes</Label>
              <Textarea
                id="notes"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Variety, irrigation setup, known issues…"
              />
            </div>

            <Button className="w-full" disabled={!canSave} onClick={() => save.mutate()}>
              {save.isPending ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Save className="mr-2 size-4" />
              )}
              Save field
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
